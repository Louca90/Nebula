import { useSharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { spring } from '../../motion';

// Planche 01 : une ligne ou un bouton appuyé « se creuse » (ressort vif), puis revient au lâcher.
// À brancher sur onPressIn / onPressOut d'un Pressable, le style sur une vue Reanimated autour.
export function usePressScale(to = 0.96, back: 'doux' | 'souple' = 'doux') {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  return {
    style,
    onPressIn: () => scale.set(spring(to, 'vif')),
    onPressOut: () => scale.set(spring(1, back)),
  };
}
