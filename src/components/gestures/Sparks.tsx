import { useEffect, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { fixed } from '../../theme';

const COUNT = 7;
const SPARK_MS = 520;

function Spark({ angle, reach, run }: { angle: number; reach: number; run: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(0);
    t.set(withTiming(1, { duration: SPARK_MS, easing: Easing.out(Easing.cubic) }));
  }, [run, t]);
  const style = useAnimatedStyle(() => {
    const k = t.get();
    return {
      opacity: k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85,
      transform: [{ translateX: Math.cos(angle) * reach * k }, { translateY: Math.sin(angle) * reach * k }, { scale: 1 - k * 0.5 }],
    };
  });
  return <Reanimated.View style={[styles.spark, style]} />;
}

// Planche 14 : sept étincelles qui partent en étoile du cœur, à chaque nouveau `token`.
export function Sparks({ token, reach = 56, style }: { token: number; reach?: number; style?: ViewStyle }) {
  const still = useReducedMotion();
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!token || still) return;
    setRun(token);
    const timer = setTimeout(() => setRun(0), SPARK_MS + 40);
    return () => clearTimeout(timer);
  }, [token, still]);
  if (!run) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, style]}>
      {Array.from({ length: COUNT }, (_, i) => (
        <Spark key={i} run={run} reach={reach} angle={-Math.PI / 2 + (i * 2 * Math.PI) / COUNT} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: fixed.heart },
});
