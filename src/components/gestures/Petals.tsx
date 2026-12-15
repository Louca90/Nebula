import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { fixed } from '../../theme';

const PETAL_MS = 900;
// Sept pétales, chacun sa direction, sa distance et sa rotation : pas une explosion régulière.
const PETALS = [
  { angle: -100, distance: 120, turn: 140, color: fixed.lilac, delay: 0 },
  { angle: -40, distance: 140, turn: -110, color: fixed.petalPink, delay: 30 },
  { angle: 10, distance: 110, turn: 90, color: fixed.white, delay: 60 },
  { angle: 70, distance: 130, turn: -160, color: fixed.lilac, delay: 20 },
  { angle: 130, distance: 120, turn: 120, color: fixed.petalPink, delay: 50 },
  { angle: 185, distance: 140, turn: -90, color: fixed.white, delay: 10 },
  { angle: 235, distance: 115, turn: 150, color: fixed.petalPink, delay: 40 },
];

function Petal({ angle, distance, turn, color, delay }: (typeof PETALS)[number]) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration: PETAL_MS, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System })));
  }, [p, delay]);
  const rad = (angle * Math.PI) / 180;
  const style = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: v < 0.7 ? 1 : (1 - v) / 0.3,
      transform: [{ translateX: Math.cos(rad) * distance * v }, { translateY: Math.sin(rad) * distance * v + 30 * v * v }, { rotate: `${turn * v}deg` }, { scale: 0.6 + 0.4 * v }],
    };
  });
  return <Reanimated.View style={[styles.petal, { backgroundColor: color }, style]} />;
}

// Planche 19 : le code est validé, sept pétales lilas, roses et blancs s'envolent du centre.
export function Petals() {
  return (
    <View pointerEvents="none" style={styles.layer}>
      {PETALS.map((petal, index) => (
        <Petal key={index} {...petal} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  petal: {
    position: 'absolute',
    width: 14,
    height: 22,
    borderTopLeftRadius: 14,
    borderBottomRightRadius: 14,
    borderTopRightRadius: 3,
    borderBottomLeftRadius: 3,
  },
});
