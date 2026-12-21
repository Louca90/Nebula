import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { interpolateColor, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { morph } from '../motion';
import { fixed, useColors } from '../theme';
import type { Tone } from '../tones';
import { LiquidFill } from './liquid';

// Des onglets découpés dans un seul dégradé (planche « Boutons vivants ») : le dégradé fait toute la barre et
// ne bouge pas ; la pilule n'en est que la découpe. Quand on glisse, seule la découpe se déplace, en ligne
// droite et sans rebond. position : la page en cours (0, 0,5, 1…), suivie au doigt quand l'écran la donne.
const EDGE = 4;

type Props<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  position?: SharedValue<number>;
  height?: number;
  tone?: Tone;
  role?: 'tab' | 'radio';
  style?: StyleProp<ViewStyle>;
};

export function CropTabs<T extends string>({ options, value, onChange, position, height = 48, tone = 'violet', role = 'tab', style }: Props<T>) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const own = useSharedValue(index);
  useEffect(() => {
    own.set(morph(index));
  }, [index, own]);
  const at = position ?? own;
  const slot = width > 0 ? (width - EDGE * 2) / options.length : 0;
  const last = options.length - 1;
  // La découpe avance, son contenu recule d'autant : le dégradé reste immobile derrière elle.
  const clip = useAnimatedStyle(() => ({ transform: [{ translateX: Math.min(last, Math.max(0, at.get())) * slot }] }));
  const counter = useAnimatedStyle(() => ({ transform: [{ translateX: -Math.min(last, Math.max(0, at.get())) * slot }] }));
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: colors.surface }, style]}
    >
      {slot > 0 && (
        <Reanimated.View pointerEvents="none" style={[styles.clip, { width: slot, borderRadius: height / 2 - EDGE }, clip]}>
          <Reanimated.View style={[styles.fill, { width: width - EDGE * 2, height: height - EDGE * 2 }, counter]}>
            <LiquidFill look="liquide" tone={tone} unit={44} />
          </Reanimated.View>
        </Reanimated.View>
      )}
      {options.map((option, slotIndex) => (
        <Pressable
          key={option.value}
          onPress={() => onChange(option.value)}
          accessibilityRole={role}
          accessibilityState={{ selected: option.value === value }}
          style={styles.tab}
        >
          <Label text={option.label} index={slotIndex} at={at} />
        </Pressable>
      ))}
    </View>
  );
}

function Label({ text, index, at }: { text: string; index: number; at: SharedValue<number> }) {
  const muted = useColors().textMuted;
  const style = useAnimatedStyle(() => ({ color: interpolateColor(Math.min(1, Math.abs(at.get() - index)), [0, 1], [fixed.white, muted]) }));
  return (
    <Reanimated.Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.label, style]}>
      {text}
    </Reanimated.Text>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: EDGE },
  clip: { position: 'absolute', top: EDGE, bottom: EDGE, left: EDGE, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  label: { fontSize: 14, fontWeight: '700' },
});
