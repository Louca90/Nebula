import { useEffect } from 'react';
import { View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { fixed } from '../theme';

// Nébula : petites barres d'égaliseur qui montent et descendent (l'autre écoute de la musique en ce
// moment). Chaque barre a son rythme, décalé, pour ne jamais battre ensemble. Mouvement réduit : barres fixes.
const BARS = [
  { duration: 420, delay: 0, low: 0.3 },
  { duration: 560, delay: 120, low: 0.2 },
  { duration: 380, delay: 240, low: 0.35 },
  { duration: 500, delay: 60, low: 0.25 },
] as const;

type Props = { size?: number; color?: string; bars?: 3 | 4 };

export function Equalizer({ size = 14, color = fixed.lilac, bars = 3 }: Props) {
  const width = Math.max(2, Math.round(size / 6));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: bars * width + (bars - 1) * width * 0.6, height: size, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
      {BARS.slice(0, bars).map((bar, index) => (
        <Bar key={index} {...bar} width={width} height={size} color={color} />
      ))}
    </View>
  );
}

function Bar({ duration, delay, low, width, height, color }: { duration: number; delay: number; low: number; width: number; height: number; color: string }) {
  const reduced = useReducedMotion();
  const level = useSharedValue(reduced ? 0.6 : low);
  useEffect(() => {
    if (reduced) return;
    const ease = Easing.inOut(Easing.quad);
    level.set(
      withDelay(
        delay,
        withRepeat(withSequence(withTiming(1, { duration, easing: ease }), withTiming(low, { duration: duration * 0.9, easing: ease }), withTiming(0.7, { duration: duration * 0.6, easing: ease }), withTiming(low, { duration: duration * 0.7, easing: ease })), -1),
      ),
    );
    return () => cancelAnimation(level);
  }, [reduced, level, delay, duration, low]);
  const style = useBarStyle(level);
  return <Reanimated.View style={[{ width, height, borderRadius: width / 2, backgroundColor: color, transformOrigin: 'bottom' }, style]} />;
}

// Une échelle verticale (pas de hauteur animée) : rien n'est remis en page à chaque image.
function useBarStyle(level: SharedValue<number>) {
  return useAnimatedStyle(() => ({ transform: [{ scaleY: level.get() }] }));
}
