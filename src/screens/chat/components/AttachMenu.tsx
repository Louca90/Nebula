import { useEffect, useState, type ComponentType } from 'react';
import { Pressable, StyleSheet, Text, View, StyleProp, ViewStyle } from 'react-native';
import * as MediaLibrary from 'expo-media-library/legacy';
import Reanimated, { interpolateColor, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';
import { Camera, ChevronRight, Eye, FileText, Images, LucideIcon, MapPin, Plus, Sticker } from 'lucide-react-native';
import { CameraIcon, type AnimatedIconProps, ImagesIcon, FileTextIcon, MapPinIcon, EyeIcon, StickerIcon } from '../../../components/AnimatedIcons';

import { PickedFile } from '../../../chat/manager';
import { Thumbnail, toPickedFile } from '../../../components/MediaPicker';
import { usePressFeedback } from '../../../components/ui';
import { Stretchy } from '../../../components/Stretchy';
import { haptics } from '../../../haptics';
import { t } from '../../../i18n';
import { DURATION, EASE, exitFade, spring, timing } from '../../../motion';
import { createStyles, fixed, radius, spacing, useColors } from '../../../theme';
import { EdgeSweep, PressGlow, usePressLight } from '../../../components/pressLight';
import { log } from '../../../log';

const BUTTON = 44;
// Largeur du « + » replié en flèche.
const FOLDED = 32;
const SHEET_MS = 300;
const TILE_MS = 320;
const TILE_FIRST_DELAY = 60;
const TILE_STEP = 28;
const RECENT_COUNT = 4;
const RECENT_STEP = 40;
// Taille des vignettes en pixels (cache partagé avec la galerie).
const RECENT_PIXELS = 256;

// Appelée depuis le fil natif : c'est un worklet.
function config(duration: number) {
  'worklet';
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

// Le bouton « + » devient la feuille (planche « Le bouton devient le menu ») : partie petite et ronde du
// coin du bouton, elle s'étire vers le haut puis en largeur, avec un ressort doux.
const sheetIn: EntryExitAnimationFunction = () => {
  'worklet';
  const soft = { damping: 16, stiffness: 170, mass: 1, reduceMotion: ReduceMotion.System };
  return {
    initialValues: { opacity: 0, transform: [{ scaleX: 0.14 }, { scaleY: 0.16 }] },
    animations: { opacity: withTiming(1, config(120)), transform: [{ scaleX: withDelay(50, withSpring(1, soft)) }, { scaleY: withSpring(1, soft) }] },
  };
};

// Chaque tuile part du coin du bouton et se pose à sa place, l'une après l'autre.
function tileIn(index: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    const run = (value: number) => withDelay(TILE_FIRST_DELAY + index * TILE_STEP, withTiming(value, config(TILE_MS)));
    return {
      initialValues: { opacity: 0, transform: [{ translateX: -30 }, { translateY: 40 }, { scale: 0.7 }] },
      animations: { opacity: run(1), transform: [{ translateX: run(0) }, { translateY: run(0) }, { scale: run(1) }] },
    };
  };
}

// Les photos récentes glissent depuis la droite.
function recentIn(index: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    const run = (value: number) => withDelay(index * RECENT_STEP, withTiming(value, config(SHEET_MS)));
    return {
      initialValues: { opacity: 0, transform: [{ translateX: 30 }] },
      animations: { opacity: run(1), transform: [{ translateX: run(0) }] },
    };
  };
}

// Le « + » de la saisie : il tourne en « × » et s'inverse (fond clair sur sombre) quand le menu est ouvert.
// folded : un long message est en cours, le « + » se replie en flèche étroite pour laisser la place au
// champ (planche « Barre de saisie qui grandit ») ; un appui sur la flèche le déplie (onUnfold).
export function AttachButton({ open, onToggle, folded = false, onUnfold }: { open: boolean; onToggle: () => void; folded?: boolean; onUnfold?: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const feedback = usePressFeedback();
  const light = usePressLight();
  const progress = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    progress.set(timing(open ? 1 : 0, 260));
  }, [open, progress]);
  const fold = useSharedValue(folded ? 1 : 0);
  useEffect(() => {
    fold.set(spring(folded ? 1 : 0, 'souple'));
  }, [folded, fold]);
  const glass = fixed.glass;
  const ink = colors.text;
  const back = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(progress.get(), [0, 1], [glass, ink]) }));
  // Replié : un rond de 32 points posé 7 points plus haut que le bas du champ (planche « .bar.long »).
  const shape = useAnimatedStyle(() => {
    const size = BUTTON - (BUTTON - FOLDED) * fold.get();
    return { width: size, height: size, borderRadius: size / 2, marginBottom: 7 * fold.get() };
  });
  const turn = useAnimatedStyle(() => ({ opacity: 1 - fold.get(), transform: [{ rotate: `${45 * progress.get() + 90 * fold.get()}deg` }, { scale: 1 - 0.6 * fold.get() }] }));
  const chevron = useAnimatedStyle(() => ({ opacity: fold.get(), transform: [{ rotate: `${-90 * (1 - fold.get())}deg` }, { scale: 0.4 + 0.6 * fold.get() }] }));
  const darkIcon = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }));
  const lightIcon = useAnimatedStyle(() => ({ opacity: progress.get() }));
  return (
    <Pressable
      onPress={folded && onUnfold ? onUnfold : onToggle}
      onPressIn={(event) => {
        feedback.onPressIn();
        light.onPressIn(event);
      }}
      onPressOut={() => {
        feedback.onPressOut();
        light.onPressOut();
      }}
      accessibilityRole="button"
      accessibilityLabel={open ? t('commun.fermer') : t('chat.joindre')}
      accessibilityState={{ expanded: open }}
    >
      <Reanimated.View ref={light.ref} style={[styles.button, back, shape, feedback.style]}>
        <PressGlow light={light} size={70} color={fixed.pressGlow} strength={0.5} centered={{ width: BUTTON, height: BUTTON }} />
        <EdgeSweep light={light} width={BUTTON} height={BUTTON} radius={BUTTON / 2} />
        <Reanimated.View pointerEvents="none" style={[styles.chevron, chevron]}>
          <ChevronRight size={18} color={colors.text} strokeWidth={2} />
        </Reanimated.View>
        <Reanimated.View style={[styles.icon, turn]}>
          <Reanimated.View style={[StyleSheet.absoluteFill, darkIcon]}>
            <Plus size={22} color={colors.text} strokeWidth={2} />
          </Reanimated.View>
          <Reanimated.View style={[StyleSheet.absoluteFill, lightIcon]}>
            <Plus size={22} color={colors.background} strokeWidth={2} />
          </Reanimated.View>
        </Reanimated.View>
      </Reanimated.View>
    </Pressable>
  );
}

// Le voile, menu ouvert : un appui referme le menu. Posé sur la conversation, l'en-tête (et la barre d'état
// au-dessus) et la bande de la saisie, il assombrit tout l'écran sauf le menu et le champ.
export function AttachScrim({ onClose, style }: { onClose: () => void; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return (
    <Reanimated.View entering={fadeIn} exiting={exitFade(DURATION.small)} style={[StyleSheet.absoluteFill, styles.scrim, style]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('commun.fermer')} />
    </Reanimated.View>
  );
}

const fadeIn: EntryExitAnimationFunction = () => {
  'worklet';
  return { initialValues: { opacity: 0 }, animations: { opacity: withTiming(1, config(220)) } };
};

// animated : une icône animée de la planche, jouée une fois à l'arrivée de la tuile.
function Tile({ icon: Icon, animated: Animated, label, primary, index, onPress }: { icon: LucideIcon; animated?: ComponentType<AnimatedIconProps>; label: string; primary?: boolean; index: number; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const feedback = usePressFeedback();
  return (
    <Reanimated.View entering={tileIn(index)} style={styles.tilePlace}>
      <Pressable onPress={onPress} onPressIn={feedback.onPressIn} onPressOut={feedback.onPressOut} accessibilityRole="button" accessibilityLabel={label}>
        <Reanimated.View style={[styles.tile, feedback.style]}>
          <View style={[styles.bubble, primary && styles.bubblePrimary]}>
            {Animated ? (
              <Animated size={22} color={primary ? colors.onSignature : colors.text} strokeWidth={1.8} autoPlay delay={220 + index * 40} />
            ) : (
              <Icon size={22} color={primary ? colors.onSignature : colors.text} strokeWidth={1.8} />
            )}
          </View>
          <Text style={styles.tileLabel} numberOfLines={1}>
            {label}
          </Text>
        </Reanimated.View>
      </Pressable>
    </Reanimated.View>
  );
}

// Les dernières photos et vidéos, seulement si la galerie est déjà permise (jamais de demande ici).
function useRecentAssets() {
  const [assets, setAssets] = useState<MediaLibrary.Asset[]>([]);
  useEffect(() => {
    let alive = true;
    MediaLibrary.getPermissionsAsync(false, ['photo', 'video'])
      .then(async ({ granted }) => {
        if (!granted) return;
        const page = await MediaLibrary.getAssetsAsync({ first: RECENT_COUNT, mediaType: ['photo', 'video'], sortBy: [['creationTime', false]] });
        if (alive) setAssets(page.assets);
      })
      .catch((e) => log.warn('récents', e));
    return () => {
      alive = false;
    };
  }, []);
  return assets;
}

function Recent({ asset, index, order, onToggle }: { asset: MediaLibrary.Asset; index: number; order: number; onToggle: (asset: MediaLibrary.Asset) => void }) {
  const styles = useStyles();
  const picked = useSharedValue(order > 0 ? 1 : 0);
  useEffect(() => {
    picked.set(timing(order > 0 ? 1 : 0, DURATION.small));
  }, [order, picked]);
  const ring = useAnimatedStyle(() => ({ opacity: picked.get() }));
  return (
    <Reanimated.View entering={recentIn(index)} style={styles.recentPlace}>
      <Pressable onPress={() => onToggle(asset)} accessibilityRole="button" accessibilityLabel={asset.filename} accessibilityState={{ selected: order > 0 }} style={styles.recent}>
        <Thumbnail asset={asset} size={RECENT_PIXELS} style={StyleSheet.absoluteFill} />
        <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.recentRing, ring]}>
          <View style={styles.recentBadge}>
            <Text style={styles.recentBadgeText}>{order > 0 ? order : ''}</Text>
          </View>
        </Reanimated.View>
      </Pressable>
    </Reanimated.View>
  );
}

type SheetProps = {
  onPhotos: () => void;
  onFile: () => void;
  // Absents (notes à moi-même) : le choix n'est pas proposé.
  onLocation?: () => void;
  onStickers?: () => void;
  // Appareil photo de Pear : la photo part directement à ce contact.
  onCamera?: () => void;
  // Galerie avec la vue unique déjà choisie.
  onOnce?: () => void;
  onSendRecent: (files: PickedFile[]) => void;
};

// Le menu Joindre : les photos récentes (un appui les choisit, « Envoyer » les envoie ensemble), puis
// une tuile par type de pièce jointe.
export function AttachSheet({ onPhotos, onFile, onLocation, onStickers, onCamera, onOnce, onSendRecent }: SheetProps) {
  const styles = useStyles();
  const recent = useRecentAssets();
  const [selected, setSelected] = useState<MediaLibrary.Asset[]>([]);
  const toggle = (asset: MediaLibrary.Asset) => {
    haptics.select();
    setSelected((current) => (current.some(({ id }) => id === asset.id) ? current.filter(({ id }) => id !== asset.id) : [...current, asset]));
  };
  const sendRecent = () => {
    try {
      onSendRecent(selected.map(toPickedFile));
    } catch (e) {
      log.warn('récents', e);
    }
  };
  const tiles = [
    { icon: Images, animated: ImagesIcon, label: t('chat.galerie'), primary: true, onPress: onPhotos },
    ...(onCamera ? [{ icon: Camera, animated: CameraIcon, label: t('chat.appareil'), onPress: onCamera }] : []),
    { icon: FileText, animated: FileTextIcon, label: t('chat.fichier'), onPress: onFile },
    ...(onLocation ? [{ icon: MapPin, animated: MapPinIcon, label: t('position.court'), onPress: onLocation }] : []),
    ...(onOnce ? [{ icon: Eye, animated: EyeIcon, label: t('chat.uneFois'), onPress: onOnce }] : []),
    ...(onStickers ? [{ icon: Sticker, animated: StickerIcon, label: t('stickers.titre'), onPress: onStickers }] : []),
  ];

  return (
    <Stretchy style={styles.sheetPlace}>
    <Reanimated.View entering={sheetIn} exiting={exitFade(DURATION.small)} style={styles.sheet} accessibilityLabel={t('chat.joindre')}>
      {recent.length > 0 && (
        <>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('chat.recents')}</Text>
            <Pressable onPress={selected.length > 0 ? sendRecent : onPhotos} hitSlop={8} accessibilityRole="button">
              <Text style={styles.sheetLink}>{selected.length > 0 ? t('galerie.envoyerN', { n: selected.length }) : t('chat.toutGalerie')}</Text>
            </Pressable>
          </View>
          <View style={styles.recents}>
            {recent.map((asset, index) => (
              <Recent key={asset.id} asset={asset} index={index} order={selected.findIndex(({ id }) => id === asset.id) + 1} onToggle={toggle} />
            ))}
          </View>
        </>
      )}
      <View style={styles.tiles}>
        {tiles.map((tile, index) => (
          <Tile key={tile.label} index={index} {...tile} />
        ))}
      </View>
    </Reanimated.View>
    </Stretchy>
  );
}

const useStyles = createStyles((colors) => ({
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: radius.full,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: fixed.glassEdge,
    boxShadow: `inset 0px 1px 0px ${fixed.glassHighlight}`,
  },
  icon: {
    width: 22,
    height: 22,
  },
  chevron: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrim: {
    backgroundColor: colors.overlay,
  },
  sheetPlace: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: '100%',
    marginBottom: spacing.sm,
  },
  sheet: {
    borderRadius: 28,
    backgroundColor: colors.elevated,
    padding: spacing.lg,
    gap: spacing.lg,
    boxShadow: `0px 8px 24px ${colors.shadow}`,
    // La feuille grandit depuis le coin du bouton « + ».
    transformOrigin: '22px 100%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  sheetLink: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.signatureStrong,
  },
  recents: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: -spacing.sm,
  },
  recentPlace: {
    flex: 1,
  },
  recent: {
    height: 86,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  recentRing: {
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: colors.signatureStrong,
    alignItems: 'flex-end',
    padding: 5,
  },
  recentBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: radius.full,
    backgroundColor: colors.signatureStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  recentBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSignature,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.sm,
  },
  tilePlace: {
    width: '33.333%',
  },
  tile: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  bubble: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubblePrimary: {
    backgroundColor: colors.signature,
  },
  tileLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
}));
