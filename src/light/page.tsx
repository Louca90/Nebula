import { createContext, type ComponentRef, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { cancelAnimation, Easing, makeMutable, ReduceMotion, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import type { Light } from './arcs';
import { dropLight, front, frontPage, registerLight, registerScroll, shift, subscribeLight } from './store';

// L'arrivée d'une page éclairée (planche « Une seule lumière ») : la page n'arrive pas d'un bloc, ses éléments
// montent l'un après l'autre (Rise), et ce qui existe déjà sur la page d'avant (la photo, le grand nombre)
// glisse de sa place à la nouvelle (Glide). Une seule horloge par page, de 0 à CLOCK_MS.
export const CLOCK_MS = 1400;
const RISE_MS = 550;
const RISE_FIRST_MS = 60;
const RISE_STEP_MS = 38;
const RISE_FROM = 14;
const GLIDE_MS = 620;
export const LIGHT_EASE = Easing.bezier(0.3, 0.75, 0.15, 1);
// La même courbe, à appeler soi-même dans un worklet.
export const lightEase = Easing.bezierFn(0.3, 0.75, 0.15, 1);

const done = makeMutable(CLOCK_MS);
type PageInfo = { key: string | null; clock: SharedValue<number> };
const PageContext = createContext<PageInfo>({ key: null, clock: done });

export function LightPage({ pageKey, clock, children }: { pageKey: string | null; clock: SharedValue<number>; children: ReactNode }) {
  const value = useMemo(() => ({ key: pageKey, clock }), [pageKey, clock]);
  return <PageContext.Provider value={value}>{children}</PageContext.Provider>;
}

export function startClock(clock: SharedValue<number>) {
  cancelAnimation(clock);
  clock.set(0);
  clock.set(withTiming(CLOCK_MS, { duration: CLOCK_MS, easing: Easing.linear, reduceMotion: ReduceMotion.System }));
}

export const usePageClock = () => useContext(PageContext).clock;

// Cette page est-elle devant ? (Celle d'en dessous reste montée : ses secondes peuvent s'arrêter.)
export function useInFront() {
  const { key } = useContext(PageContext);
  return useSyncExternalStore(subscribeLight, () => key !== null && frontPage() === key);
}

// La lumière de cette page (null : la page a son propre fond, la lumière s'arrête dessous).
export function useLight(light: Light | null) {
  const { key } = useContext(PageContext);
  const text = JSON.stringify(light);
  // Le même contenu garde le même objet : la vue native n'est prévenue que d'un vrai changement.
  const stable = useMemo(() => JSON.parse(text) as Light | null, [text]);
  useLayoutEffect(() => {
    if (key) registerLight(key, stable);
  }, [key, stable]);
  // La page s'en va : seulement si c'est encore la sienne. La même page peut déjà être remontée (deux onglets
  // touchés très vite), et sa nouvelle lumière doit rester.
  const mine = useRef<Light | null>(null);
  mine.current = stable;
  useEffect(() => {
    if (!key) return;
    return () => dropLight(key, mine.current);
  }, [key]);
}

// Le fond d'une page : sa lumière, montrée par la vue unique posée derrière toutes les pages.
export function PageLight({ light }: { light: Light }) {
  useLight(light);
  return null;
}

// Pour une page qui défile : la lumière monte avec son contenu (à passer au onScroll d'une liste animée).
export function useLightScroll() {
  const { key } = useContext(PageContext);
  const offset = useSharedValue(0);
  useEffect(() => (key ? registerScroll(key, offset) : undefined), [key, offset]);
  return useAnimatedScrollHandler((event) => {
    const y = Math.max(0, event.contentOffset.y);
    offset.set(y);
    if (front.get() === key) shift.set(y);
  });
}

// La taille réelle de la place occupée par l'app (mesurée, voir App.tsx) : celle annoncée par Android peut oublier
// une barre du téléphone, et la lumière tombait alors à côté de ce qu'elle éclaire.
type Size = { width: number; height: number };
let measured: Size | null = null;
const sizeListeners = new Set<() => void>();
export function setAppSize(width: number, height: number) {
  if (width <= 0 || height <= 0 || (measured?.width === width && measured.height === height)) return;
  measured = { width, height };
  sizeListeners.forEach((listener) => listener());
}
const subscribeSize = (listener: () => void) => {
  sizeListeners.add(listener);
  return () => {
    sizeListeners.delete(listener);
  };
};
const appSize = () => measured;

// Les longueurs de la planche sont en largeurs d'écran, et ses tailles pour un téléphone de 328 points.
export function useUnits() {
  const announced = useWindowDimensions();
  const { width, height } = useSyncExternalStore(subscribeSize, appSize) ?? announced;
  return { width, height, tall: height / width, k: width / 328, u: (points: number) => points / width };
}

// Un élément de la page : il monte de quelques points en apparaissant, à son tour (i).
export function Rise({ i = 0, style, children, pointerEvents }: { i?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only' }) {
  const { clock } = useContext(PageContext);
  const start = RISE_FIRST_MS + i * RISE_STEP_MS;
  const rise = useAnimatedStyle(() => {
    const v = lightEase(Math.min(1, Math.max(0, (clock.get() - start) / RISE_MS)));
    return { opacity: v, transform: [{ translateY: RISE_FROM * (1 - v) }] };
  });
  return (
    <Reanimated.View pointerEvents={pointerEvents} style={[style, rise]}>
      {children}
    </Reanimated.View>
  );
}

// --- Ce qui glisse d'une page à l'autre ---

type Frame = { x: number; y: number; width: number; height: number };
type Entry = { id: string; page: string | null; measure: () => Frame | null; glide: (from: Frame) => void; rest: () => void; show: (shown: boolean) => void };
const entries = new Set<Entry>();
let captured: { page: string; at: number; frames: Map<string, Frame>; sources: Map<string, Entry> } | null = null;
const FRESH_MS = 900;

// Juste avant de changer de page : où sont, sur la page qui part, la photo et le grand nombre.
export function captureGlides(page: string) {
  const frames = new Map<string, Frame>();
  const sources = new Map<string, Entry>();
  for (const entry of entries) {
    if (entry.page !== page) continue;
    const frame = entry.measure();
    if (!frame) continue;
    frames.set(entry.id, frame);
    sources.set(entry.id, entry);
  }
  captured = { page, at: Date.now(), frames, sources };
}

// Retour : la page d'en dessous est déjà montée, ses éléments repartent de ceux de la page qui s'en va.
export function glideBack(from: string, to: string) {
  captureGlides(from);
  for (const entry of entries) if (entry.page === to) arrive(entry);
  captured = null;
}

// La page est de nouveau devant (retour annulé, ou simple retour) : rien ne reste caché.
export function showGlides(page: string) {
  for (const entry of entries) if (entry.page === page) entry.show(true);
}

function arrive(entry: Entry) {
  entry.show(true);
  const from = captured?.frames.get(entry.id);
  if (!captured || !from || captured.page === entry.page || Date.now() - captured.at > FRESH_MS) {
    entry.rest();
    return;
  }
  captured.sources.get(entry.id)?.show(false);
  entry.glide(from);
}

const glideStyle = { transformOrigin: 'top left' } as const;

// Le même élément sur deux pages (même id) : il voyage de l'une à l'autre au lieu d'apparaître.
export function Glide({ id, i = 0, style, children }: { id: string; i?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { key, clock } = useContext(PageContext);
  const box = useRef<ComponentRef<typeof View>>(null);
  const way = useSharedValue(1);
  const from = useSharedValue({ x: 0, y: 0, scale: 1 });
  const shown = useSharedValue(1);
  const traveling = useSharedValue(0);
  const start = RISE_FIRST_MS + i * RISE_STEP_MS;

  useLayoutEffect(() => {
    const measure = () => {
      const frame = box.current?.getBoundingClientRect();
      return frame && frame.width > 0 && frame.height > 0 ? frame : null;
    };
    const entry: Entry = {
      id,
      page: key,
      measure,
      rest: () => traveling.set(0),
      show: (visible) => shown.set(visible ? 1 : 0),
      glide: (origin) => {
        const here = measure();
        if (!here) return;
        from.set({ x: origin.x - here.x, y: origin.y - here.y, scale: origin.height / here.height });
        traveling.set(1);
        way.set(0);
        way.set(withTiming(1, { duration: GLIDE_MS, easing: LIGHT_EASE, reduceMotion: ReduceMotion.System }));
      },
    };
    entries.add(entry);
    arrive(entry);
    return () => {
      entries.delete(entry);
    };
  }, [id, key, from, shown, traveling, way]);

  const move = useAnimatedStyle(() => {
    const v = way.get();
    const gap = from.get();
    // Rien d'où venir : il arrive comme les autres éléments de la page.
    const v0 = traveling.get() ? 1 : lightEase(Math.min(1, Math.max(0, (clock.get() - start) / RISE_MS)));
    return {
      opacity: shown.get() * v0,
      transform: [{ translateX: gap.x * (1 - v) }, { translateY: gap.y * (1 - v) + RISE_FROM * (1 - v0) }, { scale: 1 + (gap.scale - 1) * (1 - v) }],
    };
  });
  return (
    // La boîte mesurée ne bouge jamais ; seul son contenu voyage.
    <View ref={box} collapsable={false} style={style}>
      <Reanimated.View style={[glideStyle, move]}>{children}</Reanimated.View>
    </View>
  );
}
