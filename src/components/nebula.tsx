import { ReactNode, useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { haptics } from '../haptics';
import { DURATION, timing } from '../motion';
import { createStyles, fixed } from '../theme';
import { backdropWake, EdgeSweep, PressGlow, PressHalo, usePressLight, useSize } from './pressLight';

// Les fonds violets à grain des planches, déjà calculés en images (scripts/make-backgrounds.mjs) :
// rien n'est dessiné en direct, aucun coût de batterie.
const BACKDROPS = {
  horizon: require('../../assets/backgrounds/horizon.webp'),
  spot: require('../../assets/backgrounds/spot.webp'),
  amethyste: require('../../assets/backgrounds/amethyste.webp'),
  soie: require('../../assets/backgrounds/soie.webp'),
  aube: require('../../assets/backgrounds/aube.webp'),
  // Fonds ajoutés (scripts/render-extra-backgrounds.mjs), même recette que ceux des planches.
  nuit: require('../../assets/backgrounds/nuit.webp'),
  rose: require('../../assets/backgrounds/rose.webp'),
  lagune: require('../../assets/backgrounds/lagune.webp'),
  braise: require('../../assets/backgrounds/braise.webp'),
  brume: require('../../assets/backgrounds/brume.webp'),
  eclipse: require('../../assets/backgrounds/eclipse.webp'),
};
export type BackdropKind = keyof typeof BACKDROPS;
const GRAIN = require('../../assets/backgrounds/grain.webp');

// Une image locale garde sinon sa taille d'origine en points (1080 × 2337 pour un fond, 256 pour le grain),
// qui l'emporte sur absoluteFill : le fond était 2,6 fois trop grand (zoomé) et le grain s'arrêtait en carré.
// Nébula : l'image est posée dans un calque qui couvre tout le parent (bords à 0), puis remplit ce calque.
// Un « 100 % » posé directement sur l'image se calculait sans les marges intérieures du parent : sur un
// bouton, une bande sans grain restait à droite ; sur une page avec marges, le fond était trop court et
// remontait vers le haut.
const fill = { width: '100%', height: '100%' } as const;

// Le fond coule tout seul, lentement : l'image dérive et tourne à peine, et son reflet en miroir passe
// par-dessus en fondu, ce qui fait onduler le dégradé. Sous le doigt (backdropWake), il s'éveille : il
// grossit un peu et s'éclaire de lilas. Seulement des transformations d'image sur le fil natif, sans moteur
// de dessin en plus ; si Android a « supprimer les animations », le fond reste immobile.
const FLOW_MS = 26000;
const SHEEN_MS = 17000;
const loop = (duration: number) => withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }), -1, true, undefined, ReduceMotion.System);

export function Backdrop({ kind }: { kind: BackdropKind }) {
  const flow = useSharedValue(0);
  const sheen = useSharedValue(0);
  useEffect(() => {
    flow.set(loop(FLOW_MS));
    sheen.set(loop(SHEEN_MS));
    return () => {
      cancelAnimation(flow);
      cancelAnimation(sheen);
    };
  }, [flow, sheen]);
  const baseStyle = useAnimatedStyle(() => {
    const f = flow.get();
    const w = backdropWake.get();
    return {
      transform: [{ scale: 1.18 + 0.04 * f + 0.04 * w }, { translateX: -10 + 20 * f }, { translateY: 8 - 16 * f }, { rotate: `${-1.5 + 3 * f}deg` }],
    };
  });
  const mirrorStyle = useAnimatedStyle(() => {
    const s = sheen.get();
    return {
      opacity: 0.08 + 0.3 * s,
      transform: [{ scale: 1.22 - 0.04 * s }, { translateX: 12 - 24 * s }, { translateY: -6 + 12 * s }, { rotate: `${1.5 - 3 * s}deg` }, { scaleX: -1 }],
    };
  });
  const wakeStyle = useAnimatedStyle(() => ({ opacity: 0.16 * backdropWake.get() }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop]}>
      <Reanimated.View style={[StyleSheet.absoluteFill, baseStyle]}>
        <Image source={BACKDROPS[kind]} style={fill} resizeMode="cover" />
      </Reanimated.View>
      <Reanimated.View style={[StyleSheet.absoluteFill, mirrorStyle]}>
        <Image source={BACKDROPS[kind]} style={fill} resizeMode="cover" />
      </Reanimated.View>
      <Reanimated.View style={[StyleSheet.absoluteFill, styles.wake, wakeStyle]} />
    </View>
  );
}

// Le grain des fonds, en incrustation sur un bouton (Grain : 0,45 ; Fumé : 0,25).
export function GrainOverlay({ opacity }: { opacity: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={GRAIN} resizeMode="cover" style={[fill, { opacity, mixBlendMode: 'overlay' }]} />
    </View>
  );
}

type GrainButtonProps = {
  label: string;
  onPress: () => void;
  // Grain : l'action principale (lilas uni + grain). Fumé : l'action d'à côté (sombre, translucide).
  variant?: 'grain' | 'smoke';
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
};

// Appui : le bouton rétrécit à 0,97, sans rebond (planche « Mouvement »). Sous le doigt, une lueur naît où l'on
// appuie ; le Grain gonfle son halo violet, le Fumé fait courir un filet de lumière sur son bord.
export function GrainButton({ label, onPress, variant = 'grain', icon, style, disabled }: GrainButtonProps) {
  const styles = useStyles();
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const grain = variant === 'grain';
  const light = usePressLight();
  const { size, onLayout } = useSize();
  return (
    <Pressable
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
      {grain && !disabled && <PressHalo light={light} radius={26} />}
      <Reanimated.View ref={light.ref} onLayout={onLayout} style={[styles.button, grain ? styles.grain : styles.smoke, disabled && styles.disabled, pressStyle]}>
        <GrainOverlay opacity={grain ? 0.45 : 0.25} />
        <PressGlow light={light} size={150} color={grain ? fixed.white : fixed.pressGlow} strength={grain ? 0.75 : 0.4} />
        {!grain && <EdgeSweep light={light} width={size.width} height={size.height} radius={26} />}
        {icon}
        <Text style={[styles.label, grain ? styles.grainLabel : styles.smokeLabel]}>{label}</Text>
      </Reanimated.View>
    </Pressable>
  );
}

// Une surface des planches (carte, ligne) posée sur un fond à grain.
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  backdrop: {
    overflow: 'hidden',
  },
  wake: {
    backgroundColor: fixed.lilac,
    mixBlendMode: 'screen',
  },
});

const useStyles = createStyles((colors) => ({
  button: {
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 22,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  grain: {
    backgroundColor: fixed.grainButton,
    boxShadow: `inset 0px 1px 0px ${fixed.grainHighlight}, 0px 10px 30px ${fixed.grainShadow}`,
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
    fontWeight: '600',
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
