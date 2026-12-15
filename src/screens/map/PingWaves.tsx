import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

const WAVES = 3;
const WAVE_MS = 1100;
const STEP_MS = 220;

function Wave({ token, index, size, color }: { token: number; index: number; size: number; color: string }) {
  const k = useSharedValue(1);
  useEffect(() => {
    if (!token) return;
    k.set(0);
    k.set(withDelay(index * STEP_MS, withTiming(1, { duration: WAVE_MS, easing: Easing.out(Easing.cubic) })));
  }, [token, index, k]);
  const style = useAnimatedStyle(() => ({ opacity: 0.8 * (1 - k.get()), transform: [{ scale: 0.5 + 2.6 * k.get() }] }));
  return <Reanimated.View style={[styles.wave, { width: size, height: size, borderRadius: size / 2, borderColor: color }, style]} />;
}

// Planche 10 : le signe. Trois ondes partent l'une après l'autre de la position, à chaque nouveau `token`.
export function PingWaves({ token, size, color }: { token: number; size: number; color: string }) {
  const still = useReducedMotion();
  if (!token || still) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { width: size, height: size }]}>
      {Array.from({ length: WAVES }, (_, i) => (
        <Wave key={i} token={token} index={i} size={size} color={color} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  wave: { position: 'absolute', borderWidth: 2 },
});
