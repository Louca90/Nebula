import { useEffect, useRef } from 'react';
import { StyleSheet, Text, TextStyle, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { spring } from '../../motion';
import { textSheet } from '../../theme';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Un chiffre sur un rouleau : quand il change, le rouleau défile jusqu'au nouveau chiffre.
function Digit({ digit, style, line }: { digit: number; style: TextStyle; line: number }) {
  const position = useSharedValue(digit);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    position.set(spring(digit, 'doux'));
  }, [digit, position]);
  const roll = useAnimatedStyle(() => ({
    transform: [{ translateY: -position.get() * line }],
  }));
  return (
    <View style={{ height: line, overflow: 'hidden' }}>
      {/* Le chiffre visé, invisible, donne sa largeur à la colonne. */}
      <Text style={[style, styles.sizer, { lineHeight: line }]}>{DIGITS[digit]}</Text>
      <Reanimated.View style={[styles.column, roll]}>
        {DIGITS.map((value) => (
          <Text key={value} style={[style, { lineHeight: line, height: line }]}>
            {value}
          </Text>
        ))}
      </Reanimated.View>
    </View>
  );
}

// Planche 01 : « 513 km », « 5 j » : quand la valeur change, chaque chiffre roule comme un compteur
// mécanique. Les chiffres sont rangés depuis la droite : 9 → 10 fait rouler les unités, pas tout.
export function RollingText({ text, style }: { text: string; style: TextStyle }) {
  // Les marges et le placement vont à la rangée, le reste (police, couleur) à chaque chiffre.
  const { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, alignSelf, ...flat }: TextStyle = StyleSheet.flatten(style) ?? {};
  const outer = { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, alignSelf };
  const line = flat.lineHeight ?? Math.round((flat.fontSize ?? 14) * 1.3);
  const chars = [...text];
  return (
    <View accessible accessibilityLabel={text} style={[styles.row, outer]}>
      {chars.map((char, index) => {
        const key = chars.length - index;
        return /\d/.test(char) ? (
          <Digit key={`d${key}`} digit={Number(char)} style={flat} line={line} />
        ) : (
          <Text key={`c${key}`} style={[flat, { lineHeight: line }]}>
            {char}
          </Text>
        );
      })}
    </View>
  );
}

const styles = textSheet({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  sizer: {
    opacity: 0,
  },
  column: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
  },
});
