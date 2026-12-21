import { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { GrainOverlay } from './nebula';
import { fixed } from '../theme';

// Planche « Dégradés vivants » (shader « Interference ») : le dégradé liquide qui coule tout seul.
// Le shader est enregistré une fois en petite vidéo qui boucle sans raccord (360 px, 8 s, 146 Ko),
// lue par expo-video déjà présent : pas de moteur graphique en plus dans l'APK (Skia : +41 Mo).
// Le grain de film est celui des fonds, posé par-dessus.
const LIQUID = require('../../assets/liquid/liquid.mp4');

// Le liquide qui remplit son parent. Muet, sans prendre la main sur la musique d'une autre app ;
// arrêté sur une image si « Réduire les animations » est activé.
export function LiquidFill({ grain = 0.35, style }: { grain?: number; style?: StyleProp<ViewStyle> }) {
  const still = useReducedMotion();
  const player = useVideoPlayer(LIQUID, (created) => {
    created.loop = true;
    created.muted = true;
    created.audioMixingMode = 'mixWithOthers';
    created.keepScreenOnWhilePlaying = false;
  });
  useEffect(() => {
    if (still) player.pause();
    else player.play();
  }, [player, still]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} surfaceType="textureView" useExoShutter={false} />
      {grain > 0 && <GrainOverlay opacity={grain} />}
    </View>
  );
}

// Pendant un envoi (planche « Dégradés vivants », shader « Interference ») : le liquide naît sur les bords
// de la couverture et gagne vers le centre au vrai pourcentage. Le centre sombre est un ovale aux bords
// fondus qui rétrécit jusqu'à disparaître ; la poire « Envoi » (TransferPear) reste posée dans le coin.
const VEIL_FROM = 1.15;
const WOBBLE_MS = 1700;
const DONE_MS = 520;

export function LiquidVeil({ progress, done }: { progress: number; done: boolean }) {
  const still = useReducedMotion();
  const level = useSharedValue(progress);
  const wobble = useSharedValue(0);
  const gone = useSharedValue(0);

  useEffect(() => {
    level.set(withTiming(progress, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [progress, level]);

  // Les bords ondulent doucement (le centre respire de ±3 %), sauf si les animations sont réduites.
  useEffect(() => {
    if (still) return;
    wobble.set(withRepeat(withSequence(withTiming(1, { duration: WOBBLE_MS, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: WOBBLE_MS, easing: Easing.inOut(Easing.sin) })), -1, true));
    return () => cancelAnimation(wobble);
  }, [still, wobble]);

  // À 100 % : le liquide remplit tout, puis s'efface et la photo apparaît.
  useEffect(() => {
    gone.set(withTiming(done ? 1 : 0, { duration: DONE_MS, easing: Easing.out(Easing.quad) }));
  }, [done, gone]);

  const veilStyle = useAnimatedStyle(() => {
    const p = done ? 1 : level.get();
    const s = Math.max(0, VEIL_FROM * Math.pow(1 - p, 0.85) * (1 + 0.03 * wobble.get()));
    return { transform: [{ scaleX: s }, { scaleY: s * (1 - 0.02 * wobble.get()) }] };
  });
  const allStyle = useAnimatedStyle(() => ({ opacity: 1 - gone.get() }));

  return (
    <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, allStyle]}>
      <LiquidFill grain={0.4} />
      <Reanimated.View style={[StyleSheet.absoluteFill, veilStyle]}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id="veil" cx="50" cy="50" rx="50" ry="50" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={fixed.liquidDark} stopOpacity={1} />
              <Stop offset="0.62" stopColor={fixed.liquidDark} stopOpacity={0.97} />
              <Stop offset="0.85" stopColor={fixed.liquidDark} stopOpacity={0.55} />
              <Stop offset="1" stopColor={fixed.liquidDark} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="-20" y="-20" width="140" height="140" fill="url(#veil)" />
        </Svg>
      </Reanimated.View>
    </Reanimated.View>
  );
}

// Le liseré clair du haut d'une pilule lumineuse : un reflet de verre givré, du blanc vers rien.
export function LiquidSheen() {
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={fixed.white} stopOpacity={0.42} />
          <Stop offset="0.5" stopColor={fixed.white} stopOpacity={0.08} />
          <Stop offset="1" stopColor={fixed.white} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill="url(#sheen)" />
    </Svg>
  );
}
