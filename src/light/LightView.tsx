import { useEffect, useMemo, useState, useSyncExternalStore, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { NebulaLightView, type NebulaLightHandle } from '../../modules/pear-native/light';
import { motion, useColors } from '../theme';
import { lightArcs, lightColors, type Light } from './arcs';
import { currentLight, lag, setLightHandle, shift, subscribeLight } from './store';

const NOTHING: number[] = [];

// Une lumière à soi : l'appel, le verrou et la mise à jour, qui passent devant toutes les pages.
export function LightView({ light, level, paused, style, ref }: { light: Light; level?: number; paused?: boolean; style?: StyleProp<ViewStyle>; ref?: Ref<NebulaLightHandle> }) {
  const arcs = useMemo(() => lightArcs(light), [light]);
  const colors = useMemo(() => lightColors(light), [light]);
  return (
    <NebulaLightView
      ref={ref}
      pointerEvents="none"
      style={style ?? StyleSheet.absoluteFill}
      arcs={arcs}
      colors={colors}
      idle={light.idle ?? NOTHING}
      glint={light.glint ?? NOTHING}
      center={light.center}
      speed={light.speed ?? 0.085}
      energy={light.energy ?? 0}
      level={level}
      still={motion.reduced}
      paused={paused}
    />
  );
}

// Une page opaque (la carte, les réglages) finit d'abord d'arriver, puis la lumière s'arrête dessous.
const PAUSE_DELAY_MS = 700;

// Défilée avec sa page, la lumière laisse voir le fond de l'app sous elle : son bas s'y fond, au lieu d'être coupé net.
const EDGE = 180;
const EDGE_FROM = 60;

// La lumière des pages, tout au fond de l'app.
export function RootLight() {
  const { background } = useColors();
  const light = useSyncExternalStore(subscribeLight, currentLight);
  const [last, setLast] = useState<Light | null>(light);
  const [paused, setPaused] = useState(false);
  if (light && light !== last) setLast(light);
  if (light && paused) setPaused(false);
  useEffect(() => {
    if (light) return;
    const timer = setTimeout(() => setPaused(true), PAUSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [light]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: -(shift.get() + lag.get()) }] }));
  const edge = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (shift.get() + lag.get()) / EDGE_FROM)) }));
  if (!last) return null;
  return (
    <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, move]}>
      <LightView ref={setLightHandle} light={last} paused={paused && !light} />
      <Reanimated.View style={[styles.edge, edge]}>
        <Svg width="100%" height={EDGE}>
          <Defs>
            <LinearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
              <Stop offset={0} stopColor={background} stopOpacity={0} />
              <Stop offset={0.9} stopColor={background} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={EDGE} fill="url(#edge)" />
        </Svg>
      </Reanimated.View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({ edge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: EDGE } });
