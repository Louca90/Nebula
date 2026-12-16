import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { PhoneIcon, VideoIcon } from '../../../components/AnimatedIcons';
import { haptics } from '../../../haptics';
import { t } from '../../../i18n';
import { spring, timing } from '../../../motion';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { createStyles, useColors } from '../../../theme';
import type { Rect } from '../types';

const SIZE = 44;
// Distance entre les deux gouttes une fois séparées.
const GAP = 52;
const CLOSE_MS = 200;

// Appel et vidéo dans une seule goutte (planche « Deux boutons qui fusionnent ») : à l'appui sur le
// téléphone de l'en-tête, la goutte se sépare en deux, le téléphone glisse à gauche (appel vocal) et la
// caméra apparaît à sa place (appel vidéo), encore reliées par un cou qui s'affine. Un appui à côté ou le
// retour d'Android la referme.
export function CallDrop({ rect, onVoice, onVideo, onClose }: { rect: Rect; onVoice: () => void; onVideo: () => void; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const open = useSharedValue(0);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    open.set(spring(1, 'rebond'));
  }, [open]);
  const close = (then?: () => void) => {
    if (closing) return;
    setClosing(true);
    open.set(timing(0, CLOSE_MS));
    setTimeout(
      () => {
        onClose();
        then?.();
      },
      then ? 90 : CLOSE_MS,
    );
  };
  useBackInterceptor(true, () => close());

  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const left = cx - SIZE / 2;
  const top = cy - SIZE / 2;

  const voiceStyle = useAnimatedStyle(() => {
    const p = open.get();
    return { opacity: Math.min(1, p * 3), transform: [{ translateX: -GAP * p }, { scale: 0.7 + 0.3 * Math.min(1, p) }] };
  });
  const videoStyle = useAnimatedStyle(() => {
    const p = open.get();
    return { opacity: Math.min(1, Math.max(0, p)), transform: [{ scale: 0.5 + 0.5 * p }] };
  });
  // Le cou entre les deux gouttes : épais au départ, il s'affine en s'étirant.
  const neckStyle = useAnimatedStyle(() => {
    const p = Math.max(0, open.get());
    const height = SIZE * (1 - 0.5 * Math.min(1, p));
    return { opacity: Math.min(1, p * 3), width: GAP * p, height, transform: [{ translateX: -GAP * p + SIZE / 2 }, { translateY: (SIZE - height) / 2 }] };
  });

  const pick = (call: () => void) => {
    haptics.action();
    close(call);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t('commun.fermer')} />
      <View pointerEvents="box-none" style={[styles.place, { left, top }]}>
        <Reanimated.View pointerEvents="none" style={[styles.neck, neckStyle]} />
        <Reanimated.View style={[styles.drop, videoStyle]}>
          <Pressable onPress={() => pick(onVideo)} accessibilityRole="button" accessibilityLabel={t('appel.appelerVideo')} style={styles.hit}>
            <VideoIcon size={22} color={colors.text} autoPlay delay={120} />
          </Pressable>
        </Reanimated.View>
        <Reanimated.View style={[styles.drop, voiceStyle]}>
          <Pressable onPress={() => pick(onVoice)} accessibilityRole="button" accessibilityLabel={t('appel.appelerAudio')} style={styles.hit}>
            <PhoneIcon size={22} color={colors.text} autoPlay delay={120} />
          </Pressable>
        </Reanimated.View>
      </View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  place: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
  },
  drop: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.elevated,
    boxShadow: `0px 10px 28px ${colors.shadow}`,
  },
  neck: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: colors.elevated,
  },
  hit: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
