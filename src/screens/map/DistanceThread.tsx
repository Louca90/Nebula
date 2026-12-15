import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedProps, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { haptics } from '../../haptics';
import { spring } from '../../motion';
import { fixed } from '../../theme';

const HEIGHT = 64;
const END = 10;
const MAX_PULL = 26;
const STEP = 6;
const AnimatedPath = Reanimated.createAnimatedComponent(Path);

// Planche 10 : un fil entre vous deux. On le tire, il se courbe sous le doigt et le téléphone vibre de
// plus en plus avec la tension ; lâché, il oscille trois fois et se calme (ressort rebond).
export function DistanceThread({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  const cx = useSharedValue(0.5);
  const cy = useSharedValue(0);
  const lastStep = useRef(0);
  const pull = usePanGesture({
    minDistance: 0,
    runOnJS: true,
    onUpdate: (event) => {
      if (width <= 0) return;
      cx.set(Math.min(0.9, Math.max(0.1, event.x / width)));
      const bend = Math.max(-MAX_PULL, Math.min(MAX_PULL, event.y - HEIGHT / 2)) * 2;
      cy.set(bend);
      const step = Math.round(Math.abs(bend) / STEP);
      if (step !== lastStep.current) {
        lastStep.current = step;
        if (step > 0) (step > 6 ? haptics.action : haptics.tick)();
      }
    },
    onFinalize: () => {
      lastStep.current = 0;
      cy.set(spring(0, 'rebond'));
      cx.set(spring(0.5, 'doux'));
    },
  });
  const line = useAnimatedProps(() => {
    const mid = HEIGHT / 2;
    return { d: `M ${END} ${mid} Q ${cx.get() * width} ${mid + cy.get()} ${width - END} ${mid}` };
  });
  return (
    <GestureDetector gesture={pull}>
      <View style={styles.wrap} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={HEIGHT}>
            <AnimatedPath animatedProps={line} stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" strokeDasharray="1 6" />
            <Circle cx={END} cy={HEIGHT / 2} r={5} fill={fixed.lilac} />
            <Circle cx={width - END} cy={HEIGHT / 2} r={5} fill={fixed.heart} />
          </Svg>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  wrap: { height: HEIGHT, alignSelf: 'stretch' },
});
