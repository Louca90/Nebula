import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

// Planche 17 : un anneau qui se remplit autour d'une pastille (lilas pour la compression, vert pour
// l'envoi). La valeur affichée glisse vers la vraie en 2 s au plus : l'anneau ne saute jamais.
export function ProgressRing({ size, stroke = 3, progress, color, track }: { size: number; stroke?: number; progress: number; color: string; track: string }) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const shown = useSharedValue(progress);
  useEffect(() => {
    shown.set(withTiming(Math.max(0, Math.min(1, progress)), { duration: 600 }));
  }, [progress, shown]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - shown.get()) }));
  return (
    <View pointerEvents="none" style={[styles.ring, { width: size, height: size }]}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${length} ${length}`} animatedProps={props} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute' },
});
