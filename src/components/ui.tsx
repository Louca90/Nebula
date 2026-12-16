import { ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import { Image, Pressable, StyleProp, Text, View, ViewStyle } from 'react-native';
import { ArrowLeft, LucideIcon, NotebookPen, User } from 'lucide-react-native';

import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { getInsets, subscribeInsets } from '../../modules/pear-native';
import { DURATION, EASE, timing } from '../motion';
import { useMediaUri } from '../chat/media';
import { createStyles, fixed, motion, radius, spacing, useColors } from '../theme';
import { GrainButton, GrainOverlay } from './nebula';
import { EdgeSweep, PressGlow, PressHalo, usePressLight, useSize } from './pressLight';
import { t } from '../i18n';

// Les barres d'Android (en dp), toujours à jour : remesurées au déverrouillage, au retour dans l'app
// et quand on passe des gestes aux boutons.
export function useInsets() {
  return useSyncExternalStore(subscribeInsets, getInsets);
}

// La barre d'Android reste visible, sur un fond transparent : l'interface se place juste au-dessus.
export function useNavigationBarHeight() {
  return useInsets().bottom;
}

export function Screen({ children, edgeToEdgeBottom }: { children: ReactNode; edgeToEdgeBottom?: boolean }) {
  const styles = useStyles();
  const { top } = useInsets();
  return <View style={[styles.screen, { paddingTop: top }, edgeToEdgeBottom && styles.noBottom]}>{children}</View>;
}

type HeaderProps = {
  title: string;
  subtitle?: string;
  // Couleur du sous-titre (« en ligne » en couleur signature).
  subtitleColor?: string;
  // À côté du titre (indicateurs de la conversation : connexion, éphémère).
  titleAccessory?: ReactNode;
  onBack?: () => void;
  action?: ReactNode;
  avatar?: ReactNode;
  onTitlePress?: () => void;
};

type IconButtonProps = {
  onPress: () => void;
  onLongPress?: () => void;
  // Durée du maintien avant onLongPress (500 ms par défaut).
  delayLongPress?: number;
  // Début et fin de l'appui (l'anneau de maintien d'Envoyer).
  onPressIn?: () => void;
  onPressOut?: () => void;
  label: string;
  disabled?: boolean;
  hitSlop?: number;
  style?: StyleProp<ViewStyle>;
  // glass : bouton rond en verre de la planche (Retour, Appel, ⋮, +), avec lueur et contour qui fait le tour.
  // send : bouton lilas à grain (Envoyer, micro), avec en plus le halo violet qui gonfle.
  variant?: 'plain' | 'glass' | 'send';
  children: ReactNode;
};

// Taille des boutons ronds de la planche.
export const ROUND_BUTTON = 42;
export const SEND_BUTTON = 46;

// L'effet d'appui de tous les boutons, défini une seule fois : sous le doigt, échelle 0,97 et
// opacité 0,85 en motion.press, retour à l'identique avec la même courbe, sans rebond.
// Sur le fil natif (Reanimated) : l'effet ne saccade pas même si l'app est occupée.
export function usePressFeedback(scale: number = motion.pressScale, opacity: number = motion.pressOpacity) {
  const pressed = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - (1 - opacity) * pressed.get(),
    transform: [{ scale: 1 - (1 - scale) * pressed.get() }],
  }));
  return { onPressIn: () => pressed.set(timing(1, DURATION.press)), onPressOut: () => pressed.set(timing(0, DURATION.press)), style };
}

// Bouton à icône, avec l'effet d'appui commun ; une lueur lilas s'allume derrière l'icône sous le doigt
// et s'évanouit en grandissant quand on lâche.
export function IconButton({ onPress, onLongPress, delayLongPress, onPressIn, onPressOut, label, disabled, hitSlop = 12, style, variant = 'plain', children }: IconButtonProps) {
  const styles = useStyles();
  const feedback = usePressFeedback();
  const light = usePressLight();
  const { size, onLayout } = useSize();
  const shaped = variant !== 'plain';
  // Boutons ronds : lueur de la planche (70 à 80 points) ; boutons nus : lueur centrée plus large que l'icône.
  const glow = size.width ? (shaped ? (variant === 'send' ? 80 : 70) : Math.max(size.width * 1.7, size.height * 1.7, 64)) : 0;
  const round = Math.min(size.width, size.height) / 2;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      onPressIn={() => {
        feedback.onPressIn();
        light.onPressIn();
        onPressIn?.();
      }}
      onPressOut={() => {
        feedback.onPressOut();
        light.onPressOut();
        onPressOut?.();
      }}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {variant === 'send' && !disabled && <PressHalo light={light} radius={SEND_BUTTON / 2} />}
      <Reanimated.View onLayout={onLayout} style={[variant === 'glass' && styles.glassButton, variant === 'send' && styles.sendButton, style, feedback.style]}>
        {variant === 'send' && <GrainOverlay opacity={0.45} />}
        {glow > 0 && !disabled && (
          <PressGlow light={light} size={glow} color={variant === 'send' ? fixed.white : fixed.pressGlow} strength={variant === 'send' ? 0.8 : shaped ? 0.5 : 0.32} centered={size} />
        )}
        {shaped && !disabled && <EdgeSweep light={light} width={size.width} height={size.height} radius={round} />}
        {children}
      </Reanimated.View>
    </Pressable>
  );
}

// notes : l'avatar de la conversation « Notes à moi-même » (un carnet à la place de la silhouette).
export function Avatar({ uri, size = 44, notes }: { uri?: string | null; size?: number; notes?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  // Photo de profil chiffrée sur le disque (lot 2.3) : affichée depuis sa copie déchiffrée.
  const source = useMediaUri(uri, { scope: 'app' });
  if (source) return <Image source={{ uri: source }} style={shape} resizeMode="cover" />;
  return (
    <View style={[styles.avatarEmpty, shape]}>
      {notes ? <NotebookPen size={size * 0.46} color={colors.text} strokeWidth={1.75} /> : <User size={size * 0.46} color={colors.text} strokeWidth={1.75} />}
    </View>
  );
}

// Le sous-titre de l'en-tête (« Connecté », « écrit… ») change en fondu.
function FadingSubtitle({ text, color }: { text: string; color?: string }) {
  const styles = useStyles();
  const opacity = useSharedValue(1);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    opacity.set(0);
    opacity.set(withTiming(1, { duration: motion.small, easing: EASE }));
  }, [text, opacity]);
  return (
    <Reanimated.Text style={[styles.headerSubtitle, !!color && { color }, fade]} numberOfLines={1}>
      {text}
    </Reanimated.Text>
  );
}

export function Header({ title, subtitle, subtitleColor, onBack, action, avatar, onTitlePress, titleAccessory }: HeaderProps) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.header}>
      {onBack && (
        <IconButton onPress={onBack} label={t('commun.retour')} style={styles.back} variant="glass">
          <ArrowLeft size={24} color={colors.text} strokeWidth={1.75} />
        </IconButton>
      )}
      <Pressable onPress={onTitlePress} disabled={!onTitlePress} style={styles.headerTitleArea}>
        {avatar}
        <View style={styles.headerText}>
          <View style={styles.headerTitleRow}>
            <Text style={[subtitle ? styles.headerTitleSmall : styles.headerTitle, styles.headerTitleText]} numberOfLines={1}>
              {title}
            </Text>
            {titleAccessory}
          </View>
          {!!subtitle && <FadingSubtitle text={subtitle} color={subtitleColor} />}
        </View>
      </Pressable>
      {action}
    </View>
  );
}

type RowPressableProps = {
  onPress: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  label?: string;
  // Maintien : la ligne rétrécit doucement et un fond se remplit de gauche à droite pendant ce délai ; le
  // maintien aboutit à la fin (onLongPress), relâcher avant annule tout.
  holdMs?: number;
  children: ReactNode;
};

// Une ligne qu'on touche (liste, menu) : le fond d'appui suit ses coins arrondis au lieu de déborder
// en rectangle sur les bords du conteneur.
export function RowPressable({ onPress, onLongPress, style, label, holdMs, children }: RowPressableProps) {
  const styles = useStyles();
  // Une ligne se touche souvent : l'effet reste presque imperceptible (0,99), le fond fait le reste.
  const feedback = usePressFeedback(0.99, 1);
  // Une lueur lilas très douce naît sous le doigt, comme sur les boutons.
  const light = usePressLight();
  const hold = useSharedValue(0);
  // Le maintien est l'animation de la sélection elle-même : la ligne devient peu à peu la carte (fond qui
  // apparaît, coins qui s'arrondissent, léger rétrécissement), sur exactement la durée du maintien.
  const holdStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.03 * hold.get() }] }));
  const fillStyle = useAnimatedStyle(() => ({ opacity: hold.get(), borderRadius: 12 + 8 * hold.get() }));
  return (
    <Reanimated.View style={[feedback.style, holdMs ? holdStyle : null]}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={holdMs}
        ref={light.ref}
        onPressIn={(event) => {
          feedback.onPressIn();
          light.onPressIn(event);
          if (holdMs) hold.set(withTiming(1, { duration: holdMs, easing: Easing.linear }));
        }}
        onPressOut={() => {
          feedback.onPressOut();
          light.onPressOut();
          if (holdMs) hold.set(withTiming(0, { duration: 160, easing: Easing.out(Easing.quad) }));
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [styles.rowPressable, style, pressed && !holdMs && styles.rowPressed]}
      >
        {holdMs ? <Reanimated.View pointerEvents="none" style={[styles.holdFill, fillStyle]} /> : null}
        <PressGlow light={light} size={260} color={fixed.pressGlow} strength={0.16} />
        {children}
      </Pressable>
    </Reanimated.View>
  );
}

type ButtonProps = {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
};

// Nébula : tous les boutons sont ceux de la planche « Boutons pour les fonds à grain » : Grain (lilas uni,
// grain en incrustation, filet de lumière) pour l'action principale, Fumé (sombre translucide) à côté.
export function Button({ label, icon: Icon, onPress, variant = 'primary' }: ButtonProps) {
  const primary = variant === 'primary';
  return <GrainButton label={label} variant={primary ? 'grain' : 'smoke'} onPress={onPress} icon={<Icon size={20} color={primary ? fixed.onGrainButton : fixed.white} strokeWidth={1.75} />} />;
}

const useStyles = createStyles((colors) => ({
  // Planche « Interactions » : rond en verre, filet clair et reflet en haut.
  glassButton: {
    width: ROUND_BUTTON,
    height: ROUND_BUTTON,
    borderRadius: ROUND_BUTTON / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: fixed.glass,
    borderWidth: 1,
    borderColor: fixed.glassEdge,
    boxShadow: `inset 0px 1px 0px ${fixed.glassHighlight}`,
  },
  // Envoyer : lilas à grain, reflet blanc en haut et ombre violette dessous.
  sendButton: {
    width: SEND_BUTTON,
    height: SEND_BUTTON,
    borderRadius: SEND_BUTTON / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: fixed.grainButton,
    boxShadow: `inset 0px 1px 0px ${fixed.white}, 0px 8px 24px ${fixed.sendShadow}`,
  },
  // L'app s'affiche sous les barres d'Android : on réserve leur place.
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingBottom: spacing.lg,
  },
  noBottom: {
    paddingBottom: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  back: {
    marginLeft: -4,
  },
  avatarEmpty: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.text,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitleText: {
    flexShrink: 1,
  },
  headerTitleSmall: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
  headerSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
  },
  rowPressable: {
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  rowPressed: {
    backgroundColor: colors.surface,
  },
  // Le fond du maintien : il se remplit de gauche à droite derrière la ligne.
  holdFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
  },
}));
