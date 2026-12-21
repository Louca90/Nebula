import { ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Reanimated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

// Un menu qu'on peut étirer (planche « Menu qu'on étire ») : on le tire depuis n'importe où, il s'étire
// un peu vers le doigt (au plus 18 points, à peine agrandi dans ce sens) et revient en rebondissant au
// lâcher. Pas de survol : une option se choisit toujours en la touchant ; un glisser ne choisit rien.
const REACH = 18;
const SOFT = 110;
const BACK = { damping: 11, stiffness: 220, mass: 0.7, reduceMotion: ReduceMotion.System };

function rubber(offset: number) {
  'worklet';
  return Math.sign(offset) * REACH * (1 - Math.exp(-Math.abs(offset) / SOFT));
}

export function Stretchy({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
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
      dx.set(withSpring(0, BACK));
      dy.set(withSpring(0, BACK));
    },
  });
  const stretch = useAnimatedStyle(() => {
    const x = dx.get();
    const y = dy.get();
    return {
      transform: [{ translateX: x }, { translateY: y }, { scaleX: 1 + Math.abs(x) / 200 - Math.abs(y) / 600 }, { scaleY: 1 + Math.abs(y) / 200 - Math.abs(x) / 600 }],
    };
  });
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View collapsable={false} style={[style, stretch]}>
        {children}
      </Reanimated.View>
    </GestureDetector>
  );
}
