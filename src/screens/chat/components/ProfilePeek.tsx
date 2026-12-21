import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Bell, ChevronRight, Lock, Timer, UserRound } from 'lucide-react-native';

import { getContactProfile } from '../../../chat/database';
import { BellIcon, ImagesIcon, PhoneIcon, SearchIcon } from '../../../components/AnimatedIcons';
import { Avatar, IconButton, RowPressable, useInsets } from '../../../components/ui';
import { haptics } from '../../../haptics';
import { t } from '../../../i18n';
import { spring, timing } from '../../../motion';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { createStyles, fixed, radius, spacing, useColors } from '../../../theme';
import type { Rect } from '../types';

const BIG = 96;
// Sous l'en-tête : la fiche laisse voir le haut de la conversation.
const TOP_GAP = 8;
const CLOSE_MS = 260;
// Tirer plus loin que ça vers le bas renvoie la fiche dans l'avatar.
const DISMISS = 110;

type Props = {
  contactKey: string;
  name: string;
  subtitle: string;
  // Où est l'avatar de l'en-tête, en coordonnées de la fenêtre.
  from: Rect;
  ephemeralValue: string;
  notificationsValue: string;
  onCall: () => void;
  onMedia: () => void;
  onSearch: () => void;
  onEphemeral: () => void;
  onNotifications: () => void;
  onFullProfile: () => void;
  onClose: () => void;
};

// Le profil sort de l'avatar (planche « La fiche sort du bouton ») : la petite photo de l'en-tête grandit
// en fiche, la photo s'agrandit au centre, puis les actions apparaissent. On la tire vers le bas, elle
// rétrécit et rentre dans l'avatar ; le retour d'Android et un appui au-dessus font pareil.
export function ProfilePeek({ contactKey, name, subtitle, from, ephemeralValue, notificationsValue, onCall, onMedia, onSearch, onEphemeral, onNotifications, onFullProfile, onClose }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const { top: insetTop } = useInsets();
  const photo = getContactProfile(contactKey).photo_uri;
  const open = useSharedValue(0);
  const drag = useSharedValue(0);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    open.set(spring(1, 'souple'));
  }, [open]);

  const close = (then?: () => void) => {
    if (closing) return;
    setClosing(true);
    drag.set(timing(0, CLOSE_MS));
    open.set(timing(0, CLOSE_MS));
    setTimeout(() => {
      onClose();
      then?.();
    }, CLOSE_MS);
  };
  useBackInterceptor(true, () => close());
  // Une action de la fiche : la fiche rentre d'abord dans l'avatar.
  const act = (then: () => void) => () => {
    haptics.select();
    close(then);
  };

  const sheetTop = from.y + from.height + TOP_GAP;
  const target = { x: 0, y: Math.max(insetTop + 56, sheetTop), w: width, h: height - Math.max(insetTop + 56, sheetTop) };

  const sheetStyle = useAnimatedStyle(() => {
    const p = open.get();
    const mix = (a: number, b: number) => a + (b - a) * p;
    const d = drag.get();
    return {
      left: mix(from.x, target.x),
      top: mix(from.y, target.y),
      width: mix(from.width, target.w),
      height: mix(from.height, target.h),
      borderTopLeftRadius: mix(from.width / 2, 28),
      borderTopRightRadius: mix(from.width / 2, 28),
      borderBottomLeftRadius: mix(from.width / 2, 0),
      borderBottomRightRadius: mix(from.width / 2, 0),
      transform: [{ translateY: d * 0.8 }, { scale: 1 - Math.min(d, 300) / 3000 }],
    };
  });
  // La photo entière change d'échelle (avant, son cadre rétrécissait et la coupait) : à la fermeture, elle
  // retombe exactement sur celle de l'en-tête. Position et taille se lisent depuis le bord de la fiche.
  const bigStyle = useAnimatedStyle(() => {
    const p = open.get();
    const scale = (from.width + (BIG - from.width) * p) / BIG;
    const left = (target.w / 2 - BIG / 2) * p;
    const top = 34 * p;
    // L'échelle se fait autour du centre : on compense pour que le coin haut gauche tombe juste.
    const shift = (BIG * (scale - 1)) / 2;
    return { transform: [{ translateX: left + shift }, { translateY: top + shift }, { scale }] };
  });
  // Le texte garde sa largeur pendant que la fiche se referme (il ne se remet plus à la ligne) et
  // s'efface dès le début du retour : il ne reste que la photo.
  const contentStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, (open.get() - 0.6) / 0.4),
    transform: [{ translateX: ((from.width - target.w) / 2) * (1 - open.get()) }],
  }));
  // Sur la fin, le fond de la fiche s'efface derrière la photo.
  const fillStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, open.get() / 0.18)) }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, open.get())) * (1 - Math.min(drag.get(), 300) / 300) }));

  const finish = () => close();
  const pan = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-20, 20],
    onUpdate: (event) => {
      'worklet';
      drag.set(Math.max(0, event.translationY));
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.translationY > DISMISS || event.velocityY > 900) scheduleOnRN(finish);
      else drag.set(spring(0, 'doux'));
    },
  });

  const actions = [
    { key: 'call', Icon: PhoneIcon, label: t('nous.appeler'), onPress: act(onCall) },
    { key: 'media', Icon: ImagesIcon, label: t('menu.mediasCourt'), onPress: act(onMedia) },
    { key: 'search', Icon: SearchIcon, label: t('menu.chercher'), onPress: act(onSearch) },
    { key: 'bell', Icon: BellIcon, label: t('contact.notifications'), onPress: act(onNotifications) },
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Reanimated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t('commun.fermer')} />
      </Reanimated.View>
      <GestureDetector gesture={pan}>
        <Reanimated.View collapsable={false} style={[styles.sheet, sheetStyle]}>
          <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fill, fillStyle]} />
          <Reanimated.View style={[styles.big, bigStyle]}>
            <Avatar uri={photo} size={BIG} />
          </Reanimated.View>
          <Reanimated.View style={[styles.content, { width: target.w, height: target.h }, contentStyle]}>
            <View style={styles.grab} />
            <View style={styles.titleBlock}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            </View>
            <View style={styles.actions}>
              {actions.map(({ key, Icon, label, onPress }, index) => (
                <View key={key} style={styles.action}>
                  <IconButton onPress={onPress} label={label} style={styles.actionButton}>
                    <Icon size={22} color={colors.text} autoPlay delay={260 + index * 50} />
                  </IconButton>
                  <Text style={styles.actionLabel} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              ))}
            </View>
            <View style={styles.rows}>
              <View style={styles.row}>
                <Lock size={19} color={colors.signatureStrong} strokeWidth={1.8} />
                <Text style={styles.rowLabel}>{t('contact.chiffrement')}</Text>
              </View>
              <RowPressable onPress={act(onEphemeral)} style={styles.row}>
                <Timer size={19} color={colors.text} strokeWidth={1.8} />
                <Text style={styles.rowLabel}>{t('contact.ephemeres')}</Text>
                <Text style={styles.rowValue}>{ephemeralValue}</Text>
              </RowPressable>
              <RowPressable onPress={act(onNotifications)} style={styles.row}>
                <Bell size={19} color={colors.text} strokeWidth={1.8} />
                <Text style={styles.rowLabel}>{t('contact.notifications')}</Text>
                <Text style={styles.rowValue}>{notificationsValue}</Text>
              </RowPressable>
              <RowPressable onPress={act(onFullProfile)} style={styles.row}>
                <UserRound size={19} color={colors.text} strokeWidth={1.8} />
                <Text style={styles.rowLabel}>{t('menu.toutLeProfil')}</Text>
                <ChevronRight size={18} color={colors.textMuted} strokeWidth={1.8} />
              </RowPressable>
            </View>
          </Reanimated.View>
        </Reanimated.View>
      </GestureDetector>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  scrim: {
    backgroundColor: colors.overlay,
  },
  sheet: {
    position: 'absolute',
    overflow: 'hidden',
  },
  fill: {
    backgroundColor: colors.elevated,
  },
  big: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: BIG,
    height: BIG,
    borderRadius: BIG / 2,
    overflow: 'hidden',
  },
  content: {
    position: 'absolute',
    left: 0,
    top: 0,
    paddingHorizontal: spacing.lg,
  },
  grab: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    marginTop: 10,
    backgroundColor: fixed.railTrack,
  },
  titleBlock: {
    marginTop: 34 + BIG + spacing.md - 15,
    alignItems: 'center',
    gap: 2,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  action: {
    alignItems: 'center',
    gap: 6,
    width: 64,
  },
  actionButton: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  rows: {
    marginTop: spacing.lg,
    borderRadius: 20,
    backgroundColor: colors.surface,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 50,
    paddingHorizontal: spacing.md,
  },
  rowLabel: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
  },
  rowValue: {
    fontSize: 13,
    color: colors.textMuted,
  },
}));
