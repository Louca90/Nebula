import { ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { spring } from '../motion';

// Un menu ou une fenêtre qu'on peut tirer : il suit le doigt, de plus en plus freiné, puis revient à sa place
// au lâcher. Il ne se déforme pas et ne rebondit pas. Un glisser ne choisit rien : une option se touche.
const REACH = 56;
const SOFT = 130;

function rubber(offset: number) {
  'worklet';
  return Math.sign(offset) * REACH * (1 - Math.exp(-Math.abs(offset) / SOFT));
}

export function Draggable({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const pan = usePanGesture({
    minDistance: 6,
    maxPointers: 1,
    onUpdate: (event) => {
      'worklet';
      dx.set(rubber(event.translationX));
      dy.set(rubber(event.translationY));
    },
    onFinalize: () => {
      'worklet';
      dx.set(spring(0, 'souple'));
      dy.set(spring(0, 'souple'));
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: dx.get() }, { translateY: dy.get() }] }));
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View collapsable={false} style={[style, moved]}>
        {children}
      </Reanimated.View>
    </GestureDetector>
  );
}
