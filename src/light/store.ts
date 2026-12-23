import { makeMutable, ReduceMotion, withTiming, type SharedValue } from 'react-native-reanimated';

import type { NebulaLightHandle } from '../../modules/pear-native/light';
import type { Arc, Light } from './arcs';

// La lumière affichée derrière les pages : chaque page dit la sienne (useLight), et la vue unique posée au
// fond (RootLight) montre celle de la page ouverte. Changer de page la fait donc glisser, jamais couper.
const pages = new Map<string, Light>();
const listeners = new Set<() => void>();
let current = 'home';
// Une fenêtre ouverte par-dessus la page peut prendre la lumière un moment (la fenêtre Supprimer).
let guests: { light: Light }[] = [];
let handle: NebulaLightHandle | null = null;

const emit = () => listeners.forEach((listener) => listener());

export function subscribeLight(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const currentLight = (): Light | null => guests[guests.length - 1]?.light ?? pages.get(current) ?? null;

export const frontPage = () => current;

export function setLightPage(key: string) {
  if (current === key) return;
  current = key;
  follow();
  emit();
}

// Une page qui défile emmène sa lumière : front, la page ouverte ; shift, ce qu'elle a déjà défilé ; lag, ce qui
// reste à rattraper depuis la page d'avant. Séparés, ils se cumulent : défiler pendant le passage ne fait pas sauter
// la lumière.
const SHIFT_MS = 450;
// Une fenêtre a pris la lumière : elle est posée sur l'écran, pas sur la page. Rien ne doit la faire défiler.
const GUEST = '';
export const front = makeMutable('home');
export const shift = makeMutable(0);
export const lag = makeMutable(0);
const scrolls = new Map<string, SharedValue<number>>();

function follow() {
  const key = guests.length > 0 ? GUEST : current;
  const offset = scrolls.get(key)?.get() ?? 0;
  const gap = shift.get() + lag.get() - offset;
  front.set(key);
  shift.set(offset);
  if (gap === 0) return;
  lag.set(gap);
  lag.set(withTiming(0, { duration: SHIFT_MS, reduceMotion: ReduceMotion.System }));
}

export function registerScroll(key: string, offset: SharedValue<number>): () => void {
  scrolls.set(key, offset);
  return () => {
    if (scrolls.get(key) === offset) scrolls.delete(key);
  };
}

export function registerLight(key: string, light: Light | null) {
  const before = pages.get(key);
  if (light ? before === light : !before) return;
  if (light) pages.set(key, light);
  else pages.delete(key);
  if (key === current) emit();
}

export function dropLight(key: string, light: Light | null) {
  if (pages.get(key) === light) registerLight(key, null);
}

export function borrowLight(light: Light): () => void {
  const guest = { light };
  guests.push(guest);
  follow();
  emit();
  return () => {
    guests = guests.filter((item) => item !== guest);
    follow();
    emit();
  };
}

export function setLightHandle(next: NebulaLightHandle | null) {
  handle = next;
}

// La lumière naît tout de suite à cette place, puis repart vers celle de la page. null : celle-là ne bouge pas.
const KEEP = Array<number>(8).fill(9999);
export function jumpLight(arc: Arc | null, other: Arc | null = null) {
  handle?.jump([...(arc ?? KEEP), ...(other ?? KEEP)]).catch(() => {});
}

export function rippleLight(seconds: number, width: number, strength: number, gift: number) {
  handle?.ripple(seconds, width, strength, gift).catch(() => {});
}
