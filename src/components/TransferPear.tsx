import { useEffect, useRef, useState } from 'react';
import Reanimated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { t } from '../i18n';
import { EASE } from '../motion';
import { TransferAnimation } from '../screens/chat/hooks/useTransferAnimation';
import { createStyles, fixed, radius, spacing, useColors } from '../theme';
import { haptics } from '../haptics';
import { ProgressRing } from './gestures/ProgressRing';
import { Pear } from './Pear';

const SIZE = 56;
const PEAR_HEIGHT = 40;
const FADE_MS = 220;
const WAVE_MS = 600;

function config(duration: number) {
  'worklet';
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

// Photo, vidéo ou album en cours d'envoi ou de réception : une pastille dans le coin du média, avec la poire
// « Envoi » qui se remplit au pourcentage du fichier, puis passe à « Vérifié » (useTransferAnimation).
// La pastille et la poire suivent le mode : claires en clair, sombres en sombre (planches « Icône Pépins »).
export function TransferPear({ transfer, small = false }: { transfer: TransferAnimation; small?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const [mounted, setMounted] = useState(transfer.visible);
  const shown = useSharedValue(transfer.visible ? 1 : 0);

  useEffect(() => {
    if (transfer.visible) {
      setMounted(true);
      shown.set(withTiming(1, config(FADE_MS)));
      return;
    }
    shown.set(withTiming(0, config(FADE_MS)));
    const timer = setTimeout(() => setMounted(false), FADE_MS + 20);
    return () => clearTimeout(timer);
  }, [transfer.visible, shown]);

  const pill = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ scale: 0.85 + shown.get() * 0.15 }] }));

  // Planche 17 : arrivé, une onde verte part de la pastille (1 → 1,8) et un choc sourd le confirme.
  const wave = useSharedValue(0);
  const wasConfirmed = useRef(transfer.confirmed);
  useEffect(() => {
    if (transfer.confirmed && !wasConfirmed.current) {
      // Dans un album, chaque vignette a sa petite pastille : pas de choc pour chacune.
      if (!small) haptics.thud();
      wave.set(0);
      wave.set(withSequence(withTiming(1, { duration: WAVE_MS }), withTiming(0, { duration: 0 })));
    }
    wasConfirmed.current = transfer.confirmed;
  }, [transfer.confirmed, wave, small]);
  const waveStyle = useAnimatedStyle(() => ({ opacity: wave.get() > 0 ? 0.6 * (1 - wave.get()) : 0, transform: [{ scale: 1 + 0.8 * wave.get() }] }));
  const ringSize = small ? SIZE * 0.65 : SIZE;

  if (!mounted) return null;
  return (
    <Reanimated.View
      pointerEvents="none"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('chat.transfert', { pourcent: Math.round(transfer.progress * 100) })}
      style={[styles.pill, small && styles.small, pill]}
    >
      <Reanimated.View style={[styles.wave, waveStyle]} />
      {!transfer.confirmed && <ProgressRing size={ringSize} progress={transfer.progress} color={fixed.liveGreen} track={fixed.transparent} />}
      <Pear
        height={small ? PEAR_HEIGHT * 0.65 : PEAR_HEIGHT}
        color={colors.text}
        state={transfer.confirmed ? 'leaf' : 'ripening'}
        progress={transfer.progress}
        leafColor={colors.signatureStrong}
      />
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  wave: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: fixed.liveGreen,
  },
  small: {
    width: SIZE * 0.65,
    height: SIZE * 0.65,
    top: 6,
    left: 6,
  },
  pill: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: SIZE,
    height: SIZE,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    boxShadow: `0px 4px 14px ${colors.shadow}`,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
