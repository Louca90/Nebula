import { ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import { Image, Pressable, StyleProp, Text, View, ViewStyle } from 'react-native';
import { LucideIcon, NotebookPen, User } from 'lucide-react-native';

import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { getInsets, subscribeInsets } from '../../modules/pear-native';
import { DURATION, EASE, timing } from '../motion';
import { useMediaUri } from '../chat/media';
import { createStyles, fixed, motion, radius, spacing, useColors } from '../theme';
import { Glyph } from '../light/Glyph';
import { useFollow } from './follow';
import { GrainButton } from './nebula';
import { PressWake, usePressLight } from './pressLight';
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

// La page laisse voir la lumière posée derrière toutes les pages (planche « Une seule lumière »). solid : une page à
// part, qui a son propre fond.
export function Screen({ children, edgeToEdgeBottom, solid }: { children: ReactNode; edgeToEdgeBottom?: boolean; solid?: boolean }) {
  const styles = useStyles();
  const { top } = useInsets();
  return <View style={[styles.screen, { paddingTop: top }, edgeToEdgeBottom && styles.noBottom, solid && styles.solid]}>{children}</View>;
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
  onTitleLongPress?: () => void;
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
  children: ReactNode;
};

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

// Bouton à icône, avec l'effet d'appui commun (icônes simples, sans fond ni lueur).
export function IconButton({ onPress, onLongPress, delayLongPress, onPressIn, onPressOut, label, disabled, hitSlop = 12, style, children }: IconButtonProps) {
  const feedback = usePressFeedback();
  // Maintenu puis glissé, le bouton suit un peu le doigt et revient.
  const follow = useFollow();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      onPressIn={() => {
        feedback.onPressIn();
        onPressIn?.();
      }}
      onPressOut={() => {
        feedback.onPressOut();
        onPressOut?.();
      }}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Reanimated.View {...follow.handlers} style={follow.style}>
        <Reanimated.View style={[style, feedback.style]}>{children}</Reanimated.View>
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

export function Header({ title, subtitle, subtitleColor, onBack, action, avatar, onTitlePress, onTitleLongPress, titleAccessory }: HeaderProps) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.header}>
      {onBack && (
        <IconButton onPress={onBack} label={t('commun.retour')} style={styles.back}>
          <Glyph name="back" color={colors.text} />
        </IconButton>
      )}
      <Pressable onPress={onTitlePress} onLongPress={onTitleLongPress} disabled={!onTitlePress} style={styles.headerTitleArea}>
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
  // Le fond de la ligne s'éveille en lilas sous le doigt (planche « Fond qui s'éveille »).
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
        onPressIn={() => {
          feedback.onPressIn();
          light.onPressIn();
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
        {children}
        <PressWake light={light} radius={12} />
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

// Nébula : l'action principale d'un écran est la pilule lumineuse (dégradé liquide qui coule dedans, lueur
// violette) ; l'action d'à côté, le Fumé (sombre translucide). Les deux s'étirent vers le doigt.
export function Button({ label, icon: Icon, onPress, variant = 'primary' }: ButtonProps) {
  const primary = variant === 'primary';
  return <GrainButton label={label} variant={primary ? 'liquid' : 'smoke'} onPress={onPress} icon={<Icon size={20} color={fixed.white} strokeWidth={primary ? 2 : 1.75} />} />;
}

const useStyles = createStyles((colors) => ({
  // L'app s'affiche sous les barres d'Android : on réserve leur place.
  screen: {
    flex: 1,
    paddingBottom: spacing.lg,
  },
  solid: {
    backgroundColor: colors.background,
  },
  noBottom: {
    paddingBottom: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  // Les boutons ronds de la planche « Une seule lumière ».
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: fixed.light.small,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontSize: 20,
    letterSpacing: -0.3,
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
    fontSize: 17,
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
