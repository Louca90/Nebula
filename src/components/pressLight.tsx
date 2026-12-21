import { forwardRef, useId, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent, type PressableProps } from 'react-native';
import Reanimated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { EASE } from '../motion';
import { fixed } from '../theme';

// Ce que fait le bouton sous le doigt (planche « Interactions », style de l'app) : rien ne bouge au repos,
// l'effet n'existe que pendant l'appui.
// - Lueur : une lumière douce naît où l'on appuie (boutons Grain), et s'évanouit en grandissant au lâcher.
// - Reflet : un reflet clair traverse le bouton une seule fois au lâcher, pour confirmer (Accepter…).
// - Éveil : le fond d'une carte ou d'une ligne se rallume en lilas pendant l'appui, puis s'éteint.
// Pas de halo qui respire, pas de verre. Dessiné avec react-native-svg et Reanimated, déjà dans l'app.

function config(duration: number) {
  'worklet';
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

const PRESS_IN_MS = 220;
const LIFT_MS = 520;
const SHEEN_MS = 560;
const WAKE_IN_MS = 200;
const WAKE_OUT_MS = 520;

// La lumière d'un bouton : où l'on a appuyé, la lueur (0 repos, 1 appuyé, 2 relâché et éteint), le reflet
// (0 → 1 au lâcher) et l'éveil du fond (0 → 1 sous le doigt).
export function usePressLight() {
  const glow = useSharedValue(0);
  const sheen = useSharedValue(0);
  const wake = useSharedValue(0);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Le bouton lui-même : la position du doigt donnée par l'appui est celle dans l'élément touché (souvent
  // le texte ou l'icône), on la ramène au bouton.
  const ref = useRef<ComponentRef<typeof View>>(null);
  return {
    ref,
    glow,
    sheen,
    wake,
    x,
    y,
    onPressIn: (event?: GestureResponderEvent) => {
      if (event && ref.current) {
        const { pageX, pageY } = event.nativeEvent;
        ref.current.measure((_fx, _fy, _w, _h, left, top) => {
          x.set(pageX - left);
          y.set(pageY - top);
        });
      }
      glow.set(0);
      glow.set(withTiming(1, config(PRESS_IN_MS)));
      wake.set(withTiming(1, config(WAKE_IN_MS)));
    },
    onPressOut: () => {
      // Relâcher : la lueur grandit en s'effaçant, puis revient à zéro pour le prochain appui.
      glow.set(withSequence(withTiming(2, config(LIFT_MS)), withTiming(0, { duration: 0 })));
      sheen.set(0);
      sheen.set(withTiming(1, config(SHEEN_MS)));
      wake.set(withTiming(0, config(WAKE_OUT_MS)));
    },
  };
}
export type PressLight = ReturnType<typeof usePressLight>;

type GlowProps = {
  light: PressLight;
  size: number;
  // Couleur de la lueur : blanche sur le lilas, lilas sur le sombre.
  color?: string;
  // Au centre du bouton (boutons à icône) plutôt que sous le doigt.
  centered?: { width: number; height: number };
  strength?: number;
};

// La lueur, posée dans le bouton (le bouton coupe ce qui dépasse de ses coins arrondis).
export function PressGlow({ light, size, color = fixed.white, centered, strength = 0.55 }: GlowProps) {
  const id = useId().replace(/:/g, '');
  const style = useAnimatedStyle(() => {
    const p = light.glow.get();
    const scale = p <= 1 ? 0.35 + 0.65 * p : 1 + 0.55 * (p - 1);
    const opacity = p <= 1 ? p : 2 - p;
    const cx = centered ? centered.width / 2 : light.x.get();
    const cy = centered ? centered.height / 2 : light.y.get();
    return { opacity, transform: [{ translateX: cx - size / 2 }, { translateY: cy - size / 2 }, { scale }] };
  });
  return (
    <Reanimated.View pointerEvents="none" style={[styles.glow, { width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={strength} />
            <Stop offset="0.35" stopColor={color} stopOpacity={strength * 0.4} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </Reanimated.View>
  );
}

// Le reflet qui traverse le bouton une fois, au lâcher (le bouton coupe ce qui dépasse).
export function PressSheen({ light, width, height }: { light: PressLight; width: number; height: number }) {
  const id = useId().replace(/:/g, '');
  const band = Math.max(40, height * 1.4);
  const style = useAnimatedStyle(() => {
    const p = light.sheen.get();
    const visible = p > 0 && p < 1;
    return { opacity: visible ? 1 : 0, transform: [{ translateX: -band + (width + band) * p }, { skewX: '-18deg' }] };
  });
  if (!width || !height) return null;
  return (
    <Reanimated.View pointerEvents="none" style={[styles.glow, { width: band, height }, style]}>
      <Svg width={band} height={height}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={fixed.white} stopOpacity={0} />
            <Stop offset="0.5" stopColor={fixed.white} stopOpacity={0.3} />
            <Stop offset="1" stopColor={fixed.white} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={band} height={height} fill={`url(#${id})`} />
      </Svg>
    </Reanimated.View>
  );
}

// Le fond qui s'éveille : un voile lilas très léger sur toute la carte pendant l'appui.
export function PressWake({ light, radius = 0, strength = 1 }: { light: PressLight; radius?: number; strength?: number }) {
  const style = useAnimatedStyle(() => ({ opacity: light.wake.get() * strength }));
  return <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wake, { borderRadius: radius }, style]} />;
}

// Un Pressable dont le fond s'éveille sous le doigt (lignes de liste, cartes d'action). Mêmes props que
// Pressable ; radius : les coins de la surface, pour le voile.
// effect « sheen » : un reflet traverse au lâcher au lieu de l'éveil (boutons qui confirment : Accepter).
export const WakePressable = forwardRef<ComponentRef<typeof View>, PressableProps & { radius?: number; effect?: 'wake' | 'sheen'; children?: ReactNode }>(function WakePressable(
  { radius = 0, effect = 'wake', children, onPressIn, onPressOut, onLayout, ...rest },
  ref,
) {
  const light = usePressLight();
  const { size, onLayout: measure } = useSize();
  return (
    <Pressable
      ref={ref}
      {...rest}
      onLayout={(event) => {
        measure(event);
        onLayout?.(event);
      }}
      onPressIn={(event) => {
        light.onPressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        light.onPressOut();
        onPressOut?.(event);
      }}
    >
      {children}
      {effect === 'sheen' ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
          <PressSheen light={light} width={size.width} height={size.height} />
        </View>
      ) : (
        <PressWake light={light} radius={radius} />
      )}
    </Pressable>
  );
});

// La taille d'un bouton, pour la lueur centrée et le reflet.
export function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
  };
  return { size, onLayout };
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  wake: {
    backgroundColor: fixed.wake,
  },
});
