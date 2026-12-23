import { useEffect, useState, type RefObject } from 'react';
import { findNodeHandle, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Reanimated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { NebulaBlurView } from '../../modules/pear-native/blur';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { Glyph, type GlyphName } from '../light/Glyph';
import { LIGHT_EASE } from '../light/page';
import { EASE_CSS } from '../light/parts';
import { DURATION, timing } from '../motion';
import { emitTabReselect } from '../navigation/tabReselect';
import { fixed, motion, spacing, useColors } from '../theme';
import { Lily } from './Lily';
import { useNavigationBarHeight } from './ui';

export type Tab = 'home' | 'map' | 'profile';

// Une barre calme, floutée en direct, et un petit trait qui glisse sous la page ouverte. Nous (le lys), Photo,
// Position, Profil et réglages : la photo s'ouvre par-dessus, et la barre descend alors hors de l'écran.
const BAR_HEIGHT = 60;
const SIDE = 20;
const MARK_WIDTH = 16;
const SLIDE_MS = 450;
const HIDDEN_SHIFT = 90;
const LILY_SIZE = 24;
// Le flou de ce qui passe dessous (écart type en points), un peu plus vif, sous un voile sombre.
const BLUR = 28;
const SATURATION = 1.5;
// La cible du flou peut être montée un peu après la barre : on la cherche quelques images, pas plus.
const FIND_TARGET_FRAMES = 120;

type Slot = { id: Tab | 'camera'; icon: GlyphName | 'lily'; label: string };
const SLOTS: Slot[] = [
  { id: 'home', icon: 'lily', label: t('lumiere.nous') },
  { id: 'camera', icon: 'camera', label: t('lumiere.photo') },
  { id: 'map', icon: 'pin', label: t('carte.titre') },
  { id: 'profile', icon: 'user', label: t('profil.titre') },
];
const TABS: Tab[] = ['home', 'map', 'profile'];
const PLACES = TABS.map((tab) => SLOTS.findIndex((slot) => slot.id === tab));

// La place que les écrans laissent libre sous leur contenu, pour que la barre flottante ne le cache pas.
export function useBottomBarSpace() {
  return BAR_HEIGHT + spacing.md * 2 + useNavigationBarHeight();
}

// Ce qui défile s'efface derrière la barre : aucun texte ne passe collé sous le trait de la page.
const FADE_ABOVE = 10;
function BarFade({ shown, below }: { shown: boolean; below: number }) {
  const { background } = useColors();
  const height = FADE_ABOVE + BAR_HEIGHT + below;
  return (
    <Reanimated.View pointerEvents="none" style={[styles.fade, { height, bottom: -below, opacity: shown ? 1 : 0 }, fading]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="barFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={background} stopOpacity={0} />
            <Stop offset={(FADE_ABOVE + BAR_HEIGHT * 0.5) / height} stopColor={background} stopOpacity={0.7} />
            <Stop offset={(FADE_ABOVE + BAR_HEIGHT) / height} stopColor={background} stopOpacity={1} />
            <Stop offset={1} stopColor={background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#barFade)" />
      </Svg>
    </Reanimated.View>
  );
}
const fading = { transitionProperty: 'opacity' as const, transitionDuration: 300, transitionTimingFunction: EASE_CSS };

function SlotButton({ slot, active, disabled, onPress }: { slot: Slot; active: boolean; disabled: boolean; onPress: () => void }) {
  const color = active ? fixed.white : fixed.light.idle;
  // Le lys s'ouvre quand Nous est choisi et se replie sinon.
  const open = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    open.set(timing(active ? 1 : 0, DURATION.mascot));
  }, [active, open]);
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="tab" accessibilityLabel={slot.label} accessibilityState={{ selected: active, disabled }} style={[styles.slot, disabled && styles.off]}>
      {slot.icon === 'lily' ? <Lily size={LILY_SIZE} color={color} open={open} /> : <Glyph name={slot.icon} color={color} />}
    </Pressable>
  );
}

type Props = {
  shown: boolean;
  active: Tab;
  onChange: (tab: Tab) => void;
  // null : pas encore de moitié, rien à ouvrir.
  onCamera: (() => void) | null;
  // Le décalage des pages pendant un glissé entre onglets (App.tsx) ; le trait le suit.
  drag: SharedValue<number>;
  // Les pages, que la barre floute.
  blurTarget: RefObject<unknown>;
};

export function BottomBar({ shown, active, onChange, onCamera, drag, blurTarget }: Props) {
  const { width } = useWindowDimensions();
  const bottom = useNavigationBarHeight();
  const slotWidth = (width - SIDE * 2) / SLOTS.length;
  const tabIndex = Math.max(0, TABS.indexOf(active));
  const place = PLACES[tabIndex];
  const before = place - (PLACES[tabIndex - 1] ?? place);
  const after = (PLACES[tabIndex + 1] ?? place) - place;

  const visible = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    visible.set(withTiming(shown ? 1 : 0, { duration: motion.reduced ? 0 : SLIDE_MS, easing: LIGHT_EASE }));
  }, [shown, visible]);
  const barStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, visible.get() * 1.5), transform: [{ translateY: HIDDEN_SHIFT * (1 - visible.get()) }] }));

  const at = useSharedValue(place);
  // Arrivée par glissé : le trait est déjà sous le nouvel onglet ; shift retire le glissé tant que les pages
  // n'ont pas fini de se recaler.
  const shift = useSharedValue(0);
  useAnimatedReaction(
    () => drag.get(),
    (value) => {
      if (value === 0 && shift.get() !== 0) shift.set(0);
    },
  );
  useEffect(() => {
    const dragged = -drag.get() / width;
    if (Math.abs(dragged) > 0.5) {
      shift.set(dragged);
      at.set(place);
    } else at.set(withTiming(place, { duration: motion.reduced ? 0 : SLIDE_MS, easing: LIGHT_EASE }));
  }, [place, at, drag, shift, width]);
  const mark = useAnimatedStyle(() => {
    const moved = Math.max(-1, Math.min(1, -drag.get() / width - shift.get()));
    const slot = at.get() + (moved > 0 ? moved * after : moved * before);
    return { transform: [{ translateX: slot * slotWidth + (slotWidth - MARK_WIDTH) / 2 }] };
  });

  const press = (slot: Slot) => {
    haptics.select();
    if (slot.id === 'camera') onCamera?.();
    else if (slot.id === active) emitTabReselect(slot.id);
    else onChange(slot.id);
  };

  // Glisser le doigt le long de la barre : le trait suit, un cran à chaque icône passée, et le lâcher ouvre la
  // plus proche.
  const last = SLOTS.length - 1;
  const from = useSharedValue(place);
  const passed = useSharedValue(place);
  const back = () => at.set(withTiming(place, { duration: SLIDE_MS, easing: LIGHT_EASE }));
  const choose = (index: number) => {
    const slot = SLOTS[index];
    const closed = slot.id === 'camera' && !onCamera;
    if (closed || slot.id === active) back();
    else {
      press(slot);
      if (slot.id === 'camera') back();
    }
  };
  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    failOffsetY: [-20, 20],
    onActivate: () => {
      'worklet';
      from.set(at.get());
      passed.set(Math.round(at.get()));
    },
    onUpdate: (event) => {
      'worklet';
      const next = Math.min(last, Math.max(0, from.get() + event.translationX / slotWidth));
      at.set(next);
      if (Math.round(next) !== passed.get()) {
        passed.set(Math.round(next));
        scheduleOnRN(haptics.tick);
      }
    },
    onDeactivate: () => {
      'worklet';
      scheduleOnRN(choose, Math.round(at.get()));
    },
  });

  // Le numéro natif des pages : la vue floue les retrouve elle-même à chaque image dès qu'il est connu.
  const [targetId, setTargetId] = useState<number | null>(null);
  useEffect(() => {
    let frame = 0;
    let tries = 0;
    const find = () => {
      const id = blurTarget.current ? findNodeHandle(blurTarget.current as never) : null;
      if (id) setTargetId(id);
      else if (tries++ < FIND_TARGET_FRAMES) frame = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frame);
  }, [blurTarget]);

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottom + spacing.md }]}>
      {/* Pas sur la carte : elle remplit l'écran, jusque sous la barre. */}
      <BarFade shown={shown && active !== 'map'} below={bottom + spacing.md + 2} />
      <Reanimated.View pointerEvents={shown ? 'auto' : 'none'} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={barStyle}>
        <GestureDetector gesture={pan}>
          <View collapsable={false} style={styles.bar} accessibilityRole="tablist">
            <NebulaBlurView
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              targetId={targetId}
              blurRadius={BLUR}
              saturation={SATURATION}
              tint={fixed.tabBarTint}
              fallbackColor={fixed.tabBarFallback}
              edgeColor={fixed.tabBarEdge}
              edgeWidth={1}
              cornerRadius={BAR_HEIGHT / 2}
            />
            <Reanimated.View style={[styles.mark, mark]} />
            {SLOTS.map((slot) => (
              <SlotButton key={slot.id} slot={slot} active={slot.id === active} disabled={slot.id === 'camera' && !onCamera} onPress={() => press(slot)} />
            ))}
          </View>
        </GestureDetector>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', left: SIDE, right: SIDE },
  fade: { position: 'absolute', left: -SIDE, right: -SIDE },
  bar: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, flexDirection: 'row', overflow: 'hidden' },
  mark: { position: 'absolute', left: 0, bottom: 9, width: MARK_WIDTH, height: 3, borderRadius: 2, backgroundColor: fixed.light.lilac },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.4 },
});
