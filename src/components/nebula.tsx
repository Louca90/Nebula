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
import { toneMid, toneSolid, type Tone } from "../tones";
import { useFollow } from "./follow";
import { LiquidFill, type Look } from "./liquid";
import {
  PressGlow,
  PressSheen,
  PressWake,
  usePressLight,
  useSize,
} from "./pressLight";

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
const GRAIN = require("../../assets/backgrounds/grain.webp");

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

// Le grain des fonds, en incrustation sur un bouton (Grain : 0,45 ; Fumé : 0,25).
export function GrainOverlay({ opacity }: { opacity: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={GRAIN}
        resizeMode="cover"
        style={[fill, { opacity, mixBlendMode: "overlay" }]}
      />
    </View>
  );
}

// Deux pilules sur le même écran ne coulent pas pareil.
const seedOf = (label: string) => (label.length * 7.3) % 60;

// Le fond et la lueur d'un bouton vivant suivent la couleur de l'action.
const toneStyle = (tone: Tone) =>
  tone === "violet"
    ? null
    : { backgroundColor: toneSolid(tone), boxShadow: `0px 0px 20px ${toneMid(tone)}73` };

type GrainButtonProps = {
  label: string;
  onPress: () => void;
  // Sans précision : Liquide, l'action principale. Grain : le même en lilas uni. Fumé : l'action d'à côté (sombre, translucide).
  // Liquide : la pilule lumineuse (planche « Dégradés vivants ») : le dégradé qui coule dedans, givre,
  // liseré clair et lueur violette fixe. Pour l'action phare d'un écran, une seule à la fois.
  // Danger : l'action destructrice, le même bouton vivant en rouge.
  variant?: "grain" | "smoke" | "liquid" | "danger";
  // La couleur de l'action (voir tones.ts), et le dessin du dégradé (voir liquid.tsx), pour Liquide.
  tone?: Tone;
  look?: Look;
  // Compact : 44 points de haut, pour les panneaux (éditeur) où 52 serait trop.
  compact?: boolean;
  // Mini : 38 points de haut, pour un bouton dans une carte ou une ligne.
  mini?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  // Un reflet traverse aussi le bouton Grain au lâcher (Accepter, Mettre à jour, Enregistrer…).
  sheen?: boolean;
};

// Appui : le bouton rétrécit à 0,97, sans rebond (planche « Mouvement »). Sous le doigt, une lueur douce naît
// où l'on appuie sur le Grain ; le Fumé est traversé d'un reflet au lâcher.
export function GrainButton({
  label,
  onPress,
  variant = "liquid",
  icon,
  style,
  disabled,
  sheen,
  compact,
  mini,
  tone = variant === "danger" ? "rouge" : "violet",
  look,
}: GrainButtonProps) {
  const styles = useStyles();
  const scale = useSharedValue(1);
  // Maintenu puis glissé, le bouton suit un peu le doigt et revient.
  const follow = useFollow();
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: follow.x.get() }, { translateY: follow.y.get() }, { scale: scale.get() }],
  }));
  const grain = variant === "grain";
  const liquid = variant === "liquid" || variant === "danger";
  const light = usePressLight();
  const { size, onLayout } = useSize();
  return (
    <Pressable
      {...follow.handlers}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={(event) => {
        scale.set(timing(0.97, DURATION.press));
        light.onPressIn(event);
      }}
      onPressOut={() => {
        scale.set(timing(1, DURATION.press));
        light.onPressOut();
      }}
      onPress={() => {
        haptics.action();
        onPress();
      }}
      style={style}
    >
      <Reanimated.View
        ref={light.ref}
        onLayout={onLayout}
        style={[
          styles.button,
          liquid
            ? [styles.liquid, toneStyle(tone), look && styles.bare]
            : grain
              ? styles.grain
              : styles.smoke,
          compact && styles.compact,
          mini && styles.mini,
          disabled && styles.disabled,
          pressStyle,
        ]}
      >
        {liquid ? (
          <LiquidFill sheen look={look} tone={tone} seed={seedOf(label)} />
        ) : (
          <GrainOverlay opacity={grain ? 0.45 : 0.25} />
        )}
        {(grain || liquid) && !disabled && (
          <PressGlow
            light={light}
            size={150}
            color={fixed.white}
            strength={liquid ? 0.45 : 0.6}
          />
        )}
        {(!grain || sheen) && !liquid && !disabled && (
          <PressSheen light={light} width={size.width} height={size.height} />
        )}
        {icon}
        <Text
          style={[
            styles.label,
            mini && styles.miniLabel,
            liquid
              ? styles.liquidLabel
              : grain
                ? styles.grainLabel
                : styles.smokeLabel,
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
  variant?: "grain" | "smoke" | "liquid";
  size?: number;
  tone?: Tone;
}) {
  const styles = useStyles();
  const scale = useSharedValue(1);
  const light = usePressLight();
  // Maintenu puis glissé, le bouton suit un peu le doigt et revient.
  const follow = useFollow();
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: follow.x.get() }, { translateY: follow.y.get() }, { scale: scale.get() }],
  }));
  const liquid = variant === "liquid";
  return (
    <Pressable
      {...follow.handlers}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPressIn={(event) => {
        scale.set(timing(0.94, DURATION.press));
        light.onPressIn(event);
      }}
      onPressOut={() => {
        scale.set(timing(1, DURATION.press));
        light.onPressOut();
      }}
      onPress={() => {
        haptics.action();
        onPress();
      }}
    >
      <Reanimated.View
        ref={light.ref}
        style={[
          styles.round,
          liquid
            ? [styles.liquid, toneStyle(tone)]
            : variant === "grain"
              ? styles.grain
              : styles.smoke,
          { width: size, height: size, borderRadius: size / 2 },
          pressStyle,
        ]}
      >
        {liquid ? (
          <LiquidFill sheen tone={tone} seed={seedOf(label)} />
        ) : (
          <GrainOverlay opacity={variant === "grain" ? 0.45 : 0.25} />
        )}
        <PressGlow light={light} size={size * 1.6} color={fixed.white} strength={0.45} />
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
  radius = 18,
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
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 22,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  grain: {
    backgroundColor: fixed.grainButton,
    boxShadow: `inset 0px 1px 0px ${fixed.grainHighlight}, 0px 10px 30px ${fixed.grainShadow}`,
  },
  liquid: {
    backgroundColor: fixed.lilacDeep,
    borderWidth: 1.5,
    borderColor: fixed.liquidEdge,
    boxShadow: `0px 0px 22px ${fixed.liquidGlow}`,
  },
  // Un dessin à part (encre, marbre) : sans liseré ni lueur autour, le dégradé suffit.
  bare: {
    borderWidth: 0,
    boxShadow: undefined,
  },
  liquidLabel: {
    color: fixed.white,
    fontWeight: "700",
    textShadowColor: fixed.liquidText,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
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
  miniLabel: {
    fontSize: 14,
  },
  round: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  smoke: {
    backgroundColor: fixed.smokeButton,
    borderWidth: 1,
    borderColor: fixed.smokeEdge,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontSize: 15,
    fontWeight: "600",
  },
  grainLabel: {
    color: fixed.onGrainButton,
  },
  smokeLabel: {
    color: colors.text,
  },
  card: {
    borderRadius: 18,
    backgroundColor: fixed.card,
  },
}));
