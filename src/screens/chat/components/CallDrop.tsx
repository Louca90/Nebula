import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { PhoneIcon, VideoIcon } from '../../../components/AnimatedIcons';
import { haptics } from '../../../haptics';
import { t } from '../../../i18n';
import { spring, timing } from '../../../motion';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { useColors } from '../../../theme';
import { IconButton, ROUND_BUTTON } from '../../../components/ui';
import type { Rect } from '../types';

// Les deux boutons ont la taille et le verre de Retour et ⋮.
const SIZE = ROUND_BUTTON;
// Le téléphone glisse de 50 points à gauche (planche « Appel »).
const GAP = 50;
const CLOSE_MS = 200;

// Appel et vidéo (planche « Appel ») : à l'appui sur le téléphone de l'en-tête, il glisse à gauche
// (appel vocal) et la caméra apparaît à sa place (appel vidéo), deux ronds en verre séparés, sans lien
// entre eux. Un appui à côté ou le retour d'Android referme.
export function CallDrop({ rect, onVoice, onVideo, onClose }: { rect: Rect; onVoice: () => void; onVideo: () => void; onClose: () => void }) {
  const colors = useColors();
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

  const left = rect.x + rect.width / 2 - SIZE / 2;
  const top = rect.y + rect.height / 2 - SIZE / 2;

  const voiceStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -GAP * open.get() }] }));
  const videoStyle = useAnimatedStyle(() => {
    const p = open.get();
    return { opacity: Math.min(1, Math.max(0, p * 1.6)), transform: [{ scale: 0.6 + 0.4 * p }] };
  });

  const pick = (call: () => void) => {
    haptics.action();
    close(call);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t('commun.fermer')} />
      <View pointerEvents="box-none" style={[styles.place, { left, top }]}>
        <Reanimated.View style={[styles.drop, videoStyle]}>
          <IconButton onPress={() => pick(onVideo)} label={t('appel.appelerVideo')} hitSlop={4} variant="glass">
            <VideoIcon size={22} color={colors.text} autoPlay delay={150} />
          </IconButton>
        </Reanimated.View>
        <Reanimated.View style={[styles.drop, voiceStyle]}>
          <IconButton onPress={() => pick(onVoice)} label={t('appel.appelerAudio')} hitSlop={4} variant="glass">
            <PhoneIcon size={22} color={colors.text} autoPlay delay={150} />
          </IconButton>
        </Reanimated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
  },
  drop: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
