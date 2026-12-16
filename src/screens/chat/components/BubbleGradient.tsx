import { useId } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GrainOverlay } from '../../../components/nebula';
import { fixed } from '../../../theme';

// Le fond des bulles envoyées de la planche : dégradé violet à 135° (#6B3CF0 → #9C5CF5 → #C85AF5) et
// grain par-dessus. Posé derrière le contenu, avec les mêmes coins que la bulle.
export function BubbleGradient({ corners }: { corners: ViewStyle }) {
  const id = useId().replace(/:/g, '');
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, corners]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={fixed.bubbleViolet[0]} />
            <Stop offset="0.55" stopColor={fixed.bubbleViolet[1]} />
            <Stop offset="1" stopColor={fixed.bubbleViolet[2]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <GrainOverlay opacity={0.35} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
