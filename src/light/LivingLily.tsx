import { useEffect } from 'react';
import { cancelAnimation, Easing, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';

import { Lily } from '../components/Lily';
import { fixed, motion } from '../theme';

// Lily compte son ouverture en parts de 24°.
const FOLD = 24;

// Le lys de la planche : ses pétales s'ouvrent et se referment à peine, tout le temps (de 3° vers le cœur à 5°
// vers l'extérieur). energy (0 à 1) : les pensées qu'on enchaîne l'ouvrent de 19° de plus.
export function LivingLily({ size, color = fixed.light.ink, energy }: { size: number; color?: string; energy?: SharedValue<number> }) {
  const breath = useSharedValue(0);
  useEffect(() => {
    if (motion.reduced) return;
    breath.set(withRepeat(withTiming(1, { duration: 5500, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(breath);
  }, [breath]);
  const open = useDerivedValue(() => 1 + (8 * breath.get() - 3 + 19 * (energy?.get() ?? 0)) / FOLD);
  return <Lily size={size} color={color} open={open} />;
}
