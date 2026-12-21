import { ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { morph } from '../motion';
import { Draggable } from './Draggable';

// Un menu qui sort de son bouton (planche « Boutons vivants ») : le bouton grandit jusqu'à la taille du menu
// et ses coins s'adoucissent. Le contenu, lui, ne bouge pas et ne s'étire pas : il est seulement découvert.
type Props = {
  // Le coin où se trouve le bouton.
  side: 'left' | 'right';
  edge: 'top' | 'bottom';
  // La taille du bouton de départ et l'arrondi du menu ouvert.
  from?: number;
  radius: number;
  // Le fond du menu, et l'habillage de son contenu (marges, espacements).
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  // Derrière le contenu, à la taille du menu ouvert (un dégradé).
  backdrop?: ReactNode;
  label?: string;
  children: ReactNode;
};

export function Reveal({ side, edge, from = 44, radius, style, contentStyle, backdrop, label, children }: Props) {
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const open = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (width <= 0 || height <= 0) return;
    w.set(width);
    // Le contenu grandit après coup (les photos récentes arrivent) : le menu suit en douceur.
    if (placed.current) h.set(morph(height));
    else {
      placed.current = true;
      h.set(height);
      open.set(morph(1));
    }
  }, [width, height, w, h, open]);
  const clip = useAnimatedStyle(() => {
    const p = open.get();
    return {
      opacity: Math.min(1, p * 5),
      width: from + (w.get() - from) * p,
      height: from + (h.get() - from) * p,
      borderRadius: from / 2 + (radius - from / 2) * p,
    };
  });
  const corner = { [side]: 0, [edge]: 0 };
  return (
    // Ouvert, le menu se tire du doigt et revient (Draggable).
    <Draggable>
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }} accessibilityLabel={label}>
      {width > 0 && (
        <Reanimated.View style={[styles.clip, corner, style, clip]}>
          <View style={[styles.clip, corner, { width }]} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
            {backdrop}
            <View style={contentStyle}>{children}</View>
          </View>
        </Reanimated.View>
      )}
    </View>
    </Draggable>
  );
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', overflow: 'hidden' },
});
