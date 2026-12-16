import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Reanimated, { makeMutable, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { EASE } from '../motion';
import { fixed } from '../theme';

// Le bouton réagit sous le doigt (planche « Ce que fait le bouton sous le doigt ») :
// - une lueur naît où l'on appuie, et s'évanouit en grandissant quand on lâche ;
// - un filet de lumière lilas fait une fois le tour du bord ;
// - le halo violet autour du bouton principal gonfle pendant l'appui.
// Tout est dessiné avec react-native-svg et Reanimated, déjà dans l'app : rien n'alourdit l'APK.

const AnimatedRect = Reanimated.createAnimatedComponent(Rect);

function config(duration: number) {
  'worklet';
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

const PRESS_IN_MS = 220;
const LIFT_MS = 520;
const SWEEP_MS = 780;

// Le fond de la page s'éveille pendant qu'on appuie sur un bouton (planche « Le dégradé s'éveille ») :
// 0 au repos, 1 sous le doigt. Lu par Backdrop.
export const backdropWake = makeMutable(0);

// La lumière d'un bouton : où l'on a appuyé, son avancée (0 repos, 1 appuyé, 2 relâché et éteint) et le tour du bord.
export function usePressLight() {
  const glow = useSharedValue(0);
  const sweep = useSharedValue(0);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Le bouton lui-même : la position du doigt donnée par l'appui est celle dans l'élément touché (souvent
  // le texte ou l'icône), on la ramène au bouton.
  const ref = useRef<ComponentRef<typeof View>>(null);
  // Un bouton qui disparaît sous le doigt (Envoyer remplacé par le micro) ne reçoit jamais le relâcher :
  // il éteint lui-même le fond qu'il avait éveillé.
  const pressed = useRef(false);
  useEffect(
    () => () => {
      if (pressed.current) backdropWake.set(withTiming(0, config(600)));
    },
    [],
  );
  return {
    ref,
    glow,
    sweep,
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
      pressed.current = true;
      glow.set(0);
      glow.set(withTiming(1, config(PRESS_IN_MS)));
      sweep.set(0);
      sweep.set(withTiming(1, config(SWEEP_MS)));
      backdropWake.set(withTiming(1, config(260)));
    },
    onPressOut: () => {
      pressed.current = false;
      // Relâcher : la lueur grandit en s'effaçant, puis revient à zéro pour le prochain appui.
      glow.set(withSequence(withTiming(2, config(LIFT_MS)), withTiming(0, { duration: 0 })));
      backdropWake.set(withTiming(0, config(1100)));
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

// Le filet de lumière qui fait une fois le tour du bord, à l'appui.
export function EdgeSweep({ light, width, height, radius }: { light: PressLight; width: number; height: number; radius: number }) {
  const w = Math.max(0, width - 1.5);
  const h = Math.max(0, height - 1.5);
  const r = Math.min(radius, w / 2, h / 2);
  // Périmètre d'un rectangle aux coins arrondis.
  const length = 2 * (w + h) - (8 - 2 * Math.PI) * r;
  const tail = length * 0.24;
  const head = length * 0.07;
  const envelope = (p: number) => {
    'worklet';
    if (p <= 0 || p >= 1) return 0;
    return Math.min(1, p / 0.12, (1 - p) / 0.2);
  };
  const tailProps = useAnimatedProps(() => ({ strokeDashoffset: -(length * light.sweep.get()), strokeOpacity: envelope(light.sweep.get()) * 0.75 }));
  const headProps = useAnimatedProps(() => ({ strokeDashoffset: -(length * light.sweep.get() + tail - head), strokeOpacity: envelope(light.sweep.get()) }));
  if (!width || !height) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <AnimatedRect
          x={0.75}
          y={0.75}
          width={w}
          height={h}
          rx={r}
          ry={r}
          fill="none"
          stroke={fixed.lilac}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeDasharray={[tail, length]}
          animatedProps={tailProps}
        />
        <AnimatedRect
          x={0.75}
          y={0.75}
          width={w}
          height={h}
          rx={r}
          ry={r}
          fill="none"
          stroke={fixed.white}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeDasharray={[head, length]}
          animatedProps={headProps}
        />
      </Svg>
    </View>
  );
}

// Le halo violet du bouton principal : il gonfle pendant l'appui (posé derrière le bouton).
export function PressHalo({ light, radius }: { light: PressLight; radius: number }) {
  const style = useAnimatedStyle(() => {
    const p = light.glow.get();
    const on = p <= 1 ? p : 2 - p;
    return { opacity: on, transform: [{ scale: 1 + 0.04 * on }] };
  });
  return <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.halo, { borderRadius: radius }, style]} />;
}

// La taille d'un bouton, pour la lueur centrée et le tour du bord.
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
  halo: {
    boxShadow: `0px 0px 0px 5px ${fixed.haloRing}, 0px 12px 40px ${fixed.halo}`,
  },
});
