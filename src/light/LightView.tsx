import { useEffect, useMemo, useState, useSyncExternalStore, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';

import { NebulaLightView, type NebulaLightHandle } from '../../modules/pear-native/light';
import { motion } from '../theme';
import { lightArcs, lightColors, type Light } from './arcs';
import { currentLight, setLightHandle, shift, subscribeLight } from './store';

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

// La lumière des pages, tout au fond de l'app.
export function RootLight() {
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
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: -shift.get() }] }));
  if (!last) return null;
  return (
    <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, move]}>
      <LightView ref={setLightHandle} light={last} paused={paused && !light} />
    </Reanimated.View>
  );
}
