import { ReactNode } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";

import { haptics } from "../haptics";
import { DURATION, timing } from "../motion";
import { createStyles, fixed } from "../theme";
import { ToneFill } from "../light/parts";
import { toneSolid, type Tone } from "../tones";
import { useFollow } from "./follow";
import { PressWake, usePressLight } from "./pressLight";

// Les fonds violets à grain des planches, déjà calculés en images (scripts/make-backgrounds.mjs) :
// rien n'est dessiné en direct, aucun coût de batterie.
const BACKDROPS = {
  horizon: require("../../assets/backgrounds/horizon.webp"),
  spot: require("../../assets/backgrounds/spot.webp"),
  amethyste: require("../../assets/backgrounds/amethyste.webp"),
  soie: require("../../assets/backgrounds/soie.webp"),
  aube: require("../../assets/backgrounds/aube.webp"),
  // Fonds ajoutés (scripts/render-extra-backgrounds.mjs), même recette que ceux des planches.
  nuit: require("../../assets/backgrounds/nuit.webp"),
  rose: require("../../assets/backgrounds/rose.webp"),
  lagune: require("../../assets/backgrounds/lagune.webp"),
  braise: require("../../assets/backgrounds/braise.webp"),
  brume: require("../../assets/backgrounds/brume.webp"),
  eclipse: require("../../assets/backgrounds/eclipse.webp"),
};
export type BackdropKind = keyof typeof BACKDROPS;

// Une image locale garde sinon sa taille d'origine en points (1080 × 2337 pour un fond, 256 pour le grain),
// qui l'emporte sur absoluteFill : le fond était 2,6 fois trop grand (zoomé) et le grain s'arrêtait en carré.
// Nébula : l'image est posée dans un calque qui couvre tout le parent (bords à 0), puis remplit ce calque.
// Un « 100 % » posé directement sur l'image se calculait sans les marges intérieures du parent : sur un
// bouton, une bande sans grain restait à droite ; sur une page avec marges, le fond était trop court et
// remontait vers le haut.
const fill = { width: "100%", height: "100%" } as const;

export function Backdrop({ kind }: { kind: BackdropKind }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={BACKDROPS[kind]} style={fill} resizeMode="cover" />
    </View>
  );
}

// Deux boutons sur le même écran n'ont pas leur nappe claire au même endroit.
const seedOf = (label: string) => (label.length * 3.7) % 20;

type Variant = "liquid" | "danger" | "grain" | "smoke";

// Le fond d'un bouton (planche « Une seule lumière ») : la couleur de l'action, en grain vivant ; ou uni,
// clair (grain) ou gris (smoke, et le ton gris).
const live = (variant: Variant, tone: Tone) =>
  (variant === "liquid" || variant === "danger") && tone !== "gris";

type GrainButtonProps = {
  label: string;
  onPress: () => void;
  // Sans précision : l'action principale, dans sa couleur. Grain : clair, uni. Fumé : l'action d'à côté, grise.
  // Danger : l'action destructrice, en rouge.
  variant?: Variant;
  // La couleur de l'action (voir tones.ts).
  tone?: Tone;
  // Compact : 44 points de haut, pour les panneaux (éditeur) où 56 serait trop.
  compact?: boolean;
  // Mini : 38 points de haut, pour un bouton dans une carte ou une ligne.
  mini?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
};

// Appui : le bouton rétrécit à 0,98, sans rebond. Maintenu puis glissé, il suit un peu le doigt et revient.
export function GrainButton({
  label,
  onPress,
  variant = "liquid",
  icon,
  style,
  disabled,
  compact,
  mini,
  tone = variant === "danger" ? "rouge" : "violet",
}: GrainButtonProps) {
  const styles = useStyles();
  const scale = useSharedValue(1);
  const follow = useFollow();
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: follow.x.get() }, { translateY: follow.y.get() }, { scale: scale.get() }],
  }));
  const colored = live(variant, tone);
  return (
    <Pressable
      {...follow.handlers}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => scale.set(timing(0.98, DURATION.press))}
      onPressOut={() => scale.set(timing(1, DURATION.press))}
      onPress={() => {
        haptics.action();
        onPress();
      }}
      style={style}
    >
      <Reanimated.View
        style={[
          styles.button,
          variant === "grain" ? styles.grain : styles.smoke,
          colored && { backgroundColor: toneSolid(tone) },
          compact && styles.compact,
          mini && styles.mini,
          disabled && styles.disabled,
          pressStyle,
        ]}
      >
        {colored && <ToneFill tone={tone} seed={seedOf(label)} />}
        {icon}
        <Text
          style={[
            styles.label,
            mini && styles.miniLabel,
            variant === "grain" && styles.grainLabel,
          ]}
        >
          {label}
        </Text>
      </Reanimated.View>
    </Pressable>
  );
}

// Le même bouton, rond, pour une icône seule (écrire, télécharger…).
export function GrainRound({
  icon,
  label,
  onPress,
  variant = "liquid",
  size = 44,
  tone = "violet",
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: number;
  tone?: Tone;
}) {
  const styles = useStyles();
  const scale = useSharedValue(1);
  const follow = useFollow();
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: follow.x.get() }, { translateY: follow.y.get() }, { scale: scale.get() }],
  }));
  const colored = live(variant, tone);
  return (
    <Pressable
      {...follow.handlers}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPressIn={() => scale.set(timing(0.96, DURATION.press))}
      onPressOut={() => scale.set(timing(1, DURATION.press))}
      onPress={() => {
        haptics.action();
        onPress();
      }}
    >
      <Reanimated.View
        style={[
          styles.round,
          variant === "grain" ? styles.grain : styles.smoke,
          colored && { backgroundColor: toneSolid(tone) },
          { width: size, height: size, borderRadius: size / 2 },
          pressStyle,
        ]}
      >
        {colored && <ToneFill tone={tone} seed={seedOf(label)} />}
        {icon}
      </Reanimated.View>
    </Pressable>
  );
}

// Une surface des planches (carte, ligne) posée sur un fond à grain.
export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

// Une carte qu'on touche : son fond s'éveille sous le doigt (planche « Fond qui s'éveille »), avec
// l'effet d'appui des lignes (0,99). radius : les coins de la carte, pour le voile.
export function PressCard({
  children,
  style,
  radius = 26,
  onPress,
  onLongPress,
  delayLongPress,
  label,
  disabled,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  label?: string;
  disabled?: boolean;
}) {
  const light = usePressLight();
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => {
        scale.set(timing(0.99, DURATION.press));
        light.onPressIn();
      }}
      onPressOut={() => {
        scale.set(timing(1, DURATION.press));
        light.onPressOut();
      }}
    >
      <Reanimated.View style={[style, { overflow: "hidden" }, pressStyle]}>
        {children}
        <PressWake light={light} radius={radius} />
      </Reanimated.View>
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  button: {
    height: 56,
    borderRadius: 28,
    paddingHorizontal: 22,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  grain: {
    backgroundColor: fixed.grainButton,
  },
  smoke: {
    backgroundColor: fixed.smokeButton,
  },
  compact: {
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 18,
  },
  mini: {
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 16,
  },
  round: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.text,
  },
  miniLabel: {
    fontSize: 14,
  },
  grainLabel: {
    color: fixed.onGrainButton,
  },
  card: {
    borderRadius: 26,
    backgroundColor: fixed.card,
  },
}));
