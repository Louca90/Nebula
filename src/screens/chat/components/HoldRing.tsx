import { StyleSheet } from 'react-native';
import Reanimated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { fixed } from '../../../theme';

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const STROKE = 3;

// L'anneau de maintien d'Envoyer (planche « Maintenir pour programmer ») : il se remplit en lilas autour
// du bouton pendant qu'on le tient ; arrivé au bout, la programmation s'ouvre. Relâcher avant le vide.
export function HoldRing({ size, progress }: { size: number; progress: SharedValue<number> }) {
  const outer = size + 10;
  const r = (outer - STROKE) / 2;
  const length = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));
  const style = useAnimatedStyle(() => ({ opacity: progress.get() > 0.02 ? 1 : 0 }));
  return (
    <Reanimated.View pointerEvents="none" style={[styles.ring, { width: outer, height: outer, left: -5, top: -5 }, style]}>
      <Svg width={outer} height={outer} style={styles.turn}>
        <AnimatedCircle cx={outer / 2} cy={outer / 2} r={r} stroke={fixed.lilac} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${length} ${length}`} animatedProps={props} />
      </Svg>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute' },
  turn: { transform: [{ rotate: '-90deg' }] },
});
