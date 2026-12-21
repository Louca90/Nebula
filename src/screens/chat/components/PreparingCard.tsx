import { Text, View } from 'react-native';
import Reanimated from 'react-native-reanimated';
import { Film } from 'lucide-react-native';

import { enterUp } from '../../../motion';
import { t } from '../../../i18n';
import { createStyles, fixed, motion, radius, spacing, useColors } from '../../../theme';
import { LiquidFill } from '../../../components/liquid';
import { ProgressRing } from '../../../components/gestures/ProgressRing';

// Nébula : au-dessus de la saisie, pendant qu'une vidéo est compressée avant l'envoi (quelques
// secondes) : le message apparaît dans la conversation dès qu'elle est prête.
export function PreparingCard({ progress }: { progress: number }) {
  const styles = useStyles();
  const colors = useColors();
  const percent = Math.round(progress * 100);
  return (
    <Reanimated.View entering={enterUp(8, motion.small)} style={styles.card} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
      {/* Planche 17 : l'anneau lilas de la compression autour de l'icône. */}
      <View style={styles.icon}>
        {/* Planche « Dégradés vivants », coin irisé : le liquide tourne dans la pastille pendant l'attente. */}
        <View style={styles.orb}>
          <LiquidFill grain={0.3} />
          <Film size={16} color={fixed.white} strokeWidth={1.9} />
        </View>
        <ProgressRing size={40} progress={progress} color={fixed.lilac} track={colors.surface} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {t('chat.compressionVideo')}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(2, percent)}%`, backgroundColor: fixed.lilac }]} />
        </View>
      </View>
      <Text style={styles.percent}>{percent} %</Text>
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orb: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  track: {
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  fill: {
    height: 3,
    borderRadius: 2,
  },
  percent: {
    fontSize: 12,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
}));
