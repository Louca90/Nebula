import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextStyle, View } from 'react-native';
import Reanimated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { textSheet } from '../../theme';

const FLIP_MS = 260;

// Un chiffre sur volet : l'ancien bascule vers l'arrière (rotateX −90°), le nouveau arrive de l'avant.
function FlipDigit({ char, style, line }: { char: string; style: TextStyle; line: number }) {
  const [shown, setShown] = useState({ old: char, now: char });
  const flip = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setShown((current) => ({ old: current.now, now: char }));
    flip.set(0);
    flip.set(withTiming(1, { duration: FLIP_MS, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.System }));
  }, [char, flip]);
  const out = useAnimatedStyle(() => {
    const p = flip.get();
    return { opacity: p < 0.5 ? 1 : 0, transform: [{ perspective: 400 }, { rotateX: `${-90 * Math.min(1, p * 2)}deg` }] };
  });
  const into = useAnimatedStyle(() => {
    const p = flip.get();
    return { opacity: p >= 0.5 ? 1 : 0, transform: [{ perspective: 400 }, { rotateX: `${90 * (1 - Math.max(0, (p - 0.5) * 2))}deg` }] };
  });
  return (
    <View style={{ height: line }}>
      <Text style={[style, styles.sizer, { lineHeight: line }]}>{shown.now}</Text>
      <Reanimated.Text style={[style, styles.layer, { lineHeight: line }, out]}>{shown.old}</Reanimated.Text>
      <Reanimated.Text style={[style, styles.layer, { lineHeight: line }, into]}>{shown.now}</Reanimated.Text>
    </View>
  );
}

// Planche 12 : le nombre de jours sur des volets, chaque chiffre qui change bascule en 3D.
export function FlipText({ text, style }: { text: string; style: TextStyle }) {
  const { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, alignSelf, ...flat }: TextStyle = StyleSheet.flatten(style) ?? {};
  const outer = { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, alignSelf };
  const line = flat.lineHeight ?? Math.round((flat.fontSize ?? 14) * 1.3);
  const chars = [...text];
  return (
    <View accessible accessibilityLabel={text} style={[styles.row, outer]}>
      {chars.map((char, index) => (
        <FlipDigit key={chars.length - index} char={char} style={flat} line={line} />
      ))}
    </View>
  );
}

const styles = textSheet({
  row: { flexDirection: 'row' },
  sizer: { opacity: 0 },
  layer: { position: 'absolute', left: 0, right: 0, top: 0, textAlign: 'center' },
});
