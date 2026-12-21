import { ComponentType, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { fixed } from '../theme';
import { toneSolid, type Tone } from '../tones';
import { LiquidFill, type Look } from './liquid';

// La fenêtre en pleine couleur (planche « Boutons vivants ») : le dégradé de l'action remplit toute la carte,
// un voile sombre descend vers le texte, l'icône est en haut à gauche, le titre en grand, puis les boutons.
type Props = {
  tone?: Tone;
  look?: Look;
  icon?: ComponentType<{ size: number; color: string; strokeWidth: number }>;
  // À la place de l'icône (le lys de la mise à jour).
  mark?: ReactNode;
  title: string;
  message?: string;
  children?: ReactNode;
};

export function LiquidWindow({ tone = 'violet', look = 'liquide', icon: Icon, mark, title, message, children }: Props) {
  return (
    <View style={[styles.card, { backgroundColor: toneSolid(tone) }]} accessibilityRole="alert" accessibilityViewIsModal>
      <LiquidFill tone={tone} look={look} unit={96} />
      <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="veil" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={fixed.windowVeilTop} />
            <Stop offset="0.62" stopColor={fixed.windowVeilLow} />
            <Stop offset="1" stopColor={fixed.windowVeilLow} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#veil)" />
      </Svg>
      <View style={styles.top}>{mark ?? (Icon && <Icon size={34} color={fixed.white} strokeWidth={1.8} />)}</View>
      <Text style={styles.title}>{title}</Text>
      {!!message && <Text style={styles.message}>{message}</Text>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', borderRadius: 34, overflow: 'hidden', paddingTop: 24, paddingHorizontal: 22, paddingBottom: 14 },
  top: { minHeight: 92, alignItems: 'flex-start' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4, color: fixed.white },
  message: { marginTop: 6, fontSize: 15, lineHeight: 21, color: fixed.windowText },
});
