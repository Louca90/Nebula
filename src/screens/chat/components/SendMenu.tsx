import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Clock, Heart } from 'lucide-react-native';
import Reanimated from 'react-native-reanimated';

import { LiquidFill } from '../../../components/liquid';
import { Reveal } from '../../../components/Reveal';
import { haptics } from '../../../haptics';
import { t } from '../../../i18n';
import { DURATION, enterUp, exitFade } from '../../../motion';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { createStyles, fixed } from '../../../theme';
import { toneSolid } from '../../../tones';
import type { Rect } from '../types';

const WIDTH = 232;

// Maintenir Envoyer : le bouton grandit et propose « Message spécial » (part tout de suite, en grand) ou
// « Programmer » (choisir l'heure). Deux choix séparés : un message programmé n'est jamais spécial.
export function SendMenu({ from, onSpecial, onSchedule, onClose }: { from: Rect; onSpecial: () => void; onSchedule: () => void; onClose: () => void }) {
  const styles = useStyles();
  const screen = useWindowDimensions();
  useBackInterceptor(true, onClose);
  const pick = (then: () => void) => () => {
    haptics.action();
    onClose();
    then();
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Reanimated.View entering={enterUp(0)} exiting={exitFade(DURATION.small)} style={[StyleSheet.absoluteFill, styles.scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('commun.fermer')} />
      </Reanimated.View>
      <Reanimated.View exiting={exitFade(DURATION.small)} style={[styles.place, { top: 0, height: from.y + from.height, right: screen.width - from.x - from.width }]} pointerEvents="box-none">
        <Reveal side="right" edge="bottom" from={from.width} radius={28} style={styles.menu} contentStyle={styles.content} backdrop={<LiquidFill look="liquide" />}>
          <Pressable onPress={pick(onSpecial)} accessibilityRole="menuitem" accessibilityLabel={t('boutons.special')} style={({ pressed }) => [styles.row, styles.special, pressed && styles.pressed]}>
            <LiquidFill look="liquide" tone="rose" seed={3} />
            <Heart size={19} color={fixed.white} fill={fixed.white} strokeWidth={1.8} />
            <Text style={styles.label} numberOfLines={1}>{t('boutons.special')}</Text>
          </Pressable>
          <Pressable onPress={pick(onSchedule)} accessibilityRole="menuitem" accessibilityLabel={t('boutons.programmer')} style={({ pressed }) => [styles.row, styles.schedule, pressed && styles.pressed]}>
            <Clock size={19} color={fixed.white} strokeWidth={2} />
            <Text style={styles.label} numberOfLines={1}>{t('boutons.programmer')}</Text>
          </Pressable>
        </Reveal>
      </Reanimated.View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  scrim: { backgroundColor: colors.overlay },
  place: { position: 'absolute', width: WIDTH, justifyContent: 'flex-end' },
  menu: { backgroundColor: toneSolid('violet') },
  content: { padding: 8, gap: 8 },
  row: { height: 52, borderRadius: 20, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  special: { backgroundColor: toneSolid('rose') },
  schedule: { backgroundColor: fixed.onLiquidSoft },
  pressed: { opacity: 0.8 },
  label: { flex: 1, fontSize: 15, fontWeight: '700', color: fixed.white },
}));
