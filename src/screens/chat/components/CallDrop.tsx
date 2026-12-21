import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { PhoneIcon, VideoIcon } from '../../../components/AnimatedIcons';
import { LiquidFill } from '../../../components/liquid';
import { haptics } from '../../../haptics';
import { t } from '../../../i18n';
import { spring, timing } from '../../../motion';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { createStyles, fixed } from '../../../theme';
import { toneSolid } from '../../../tones';
import type { Rect } from '../types';

// Taille des deux ronds, et l'écart entre eux.
const SIZE = 48;
const GAP = 10;
const CLOSE_MS = 180;

// Appel et vidéo (planche « Interactions ») : à l'appui sur le téléphone, deux ronds séparés sortent du
// bouton, l'un sous l'autre, verts comme tout ce qui appelle, chacun avec son nom. Aucune liaison entre eux.
// Un appui à côté ou le retour d'Android referme. above : les ronds montent au lieu de descendre.
export function CallDrop({ rect, onVoice, onVideo, onClose, above = false }: { rect: Rect; onVoice: () => void; onVideo: () => void; onClose: () => void; above?: boolean }) {
  const styles = useStyles();
  const open = useSharedValue(0);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    open.set(spring(1, 'souple'));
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
  const top = above ? rect.y - GAP - SIZE : rect.y + rect.height + GAP;
  const dir = above ? -1 : 1;

  const firstStyle = useAnimatedStyle(() => {
    const p = open.get();
    return { opacity: Math.min(1, p * 1.6), transform: [{ translateY: -dir * 28 * (1 - p) }, { scale: 0.4 + 0.6 * p }] };
  });
  const secondStyle = useAnimatedStyle(() => {
    const p = open.get();
    return { opacity: Math.min(1, Math.max(0, p * 1.6 - 0.25)), transform: [{ translateY: dir * (SIZE + GAP) * p - dir * 28 * (1 - p) }, { scale: 0.4 + 0.6 * p }] };
  });

  const pick = (call: () => void) => {
    haptics.action();
    close(call);
  };

  const items = [
    { key: 'voice', Icon: PhoneIcon, label: t('appel.appelerAudio'), short: t('appel.vocal'), onPress: () => pick(onVoice), style: firstStyle },
    { key: 'video', Icon: VideoIcon, label: t('appel.appelerVideo'), short: t('appel.video'), onPress: () => pick(onVideo), style: secondStyle },
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t('commun.fermer')} />
      <View pointerEvents="box-none" style={[styles.place, { left, top }]}>
        {items.map(({ key, Icon, label, short, onPress, style }, index) => (
          <Reanimated.View key={key} style={[styles.drop, style]}>
            <Text style={styles.label} numberOfLines={1}>
              {short}
            </Text>
            <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
              <LiquidFill look="liquide" tone="vert" seed={index} />
              <Icon size={22} color={fixed.white} autoPlay delay={120 + index * 60} />
            </Pressable>
          </Reanimated.View>
        ))}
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
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  round: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: toneSolid('vert'),
    boxShadow: `0px 10px 26px ${fixed.dropShadow}`,
  },
  pressed: {
    opacity: 0.8,
  },
  label: {
    fontSize: 13,
    color: colors.text,
    backgroundColor: colors.elevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
}));
