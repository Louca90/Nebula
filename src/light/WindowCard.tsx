import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { fixed, textSheet } from '../theme';

const L = fixed.light;

// La fenêtre de la planche « Une seule lumière » (écran Supprimer) : une carte grise, un titre en grand, une
// phrase, puis les boutons, tous de la même taille. La couleur est seulement dans le bouton qui agit.
export function WindowCard({ mark, title, message, children }: { mark?: ReactNode; title: string; message?: string; children?: ReactNode }) {
  return (
    <View style={styles.card} accessibilityRole="alert" accessibilityViewIsModal>
      {mark}
      <Text style={styles.title}>{title}</Text>
      {!!message && <Text style={styles.message}>{message}</Text>}
      <View style={styles.rest}>{children}</View>
    </View>
  );
}

const styles = textSheet({
  card: { width: '100%', borderRadius: 36, backgroundColor: L.raised, paddingTop: 26, paddingHorizontal: 16, paddingBottom: 16 },
  title: { paddingHorizontal: 4, fontSize: 24, lineHeight: 27, fontWeight: '600', letterSpacing: -0.6, color: L.ink },
  message: { marginTop: 8, paddingHorizontal: 4, fontSize: 15, lineHeight: 20, color: L.soft },
  rest: { marginTop: 22, gap: 10 },
});
