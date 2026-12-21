import { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { NebulaLiquidView } from '../../modules/pear-native/liquid';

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

// Pendant un envoi : le shader de la planche « L'envoi, comme Interference », recopié tel quel et calculé en
// direct (NebulaLiquidView) : le dégradé coule, le grain fourmille, des poussières scintillent, et la lueur
// liquide naît sur les bords de la couverture, ondule et gagne vers le centre au vrai pourcentage. À 100 %
// elle remplit tout, puis s'efface et la photo apparaît. La poire « Envoi » (TransferPear) reste par-dessus.
const DONE_MS = 520;

export function LiquidVeil({ progress, done, radius = 0, seed = 0 }: { progress: number; done: boolean; radius?: number; seed?: number }) {
  const still = useReducedMotion();
  const gone = useSharedValue(0);

  useEffect(() => {
    gone.set(withDelay(done ? 380 : 0, withTiming(done ? 1 : 0, { duration: DONE_MS, easing: Easing.out(Easing.quad) })));
  }, [done, gone]);

  const allStyle = useAnimatedStyle(() => ({ opacity: 1 - gone.get() }));

  return (
    <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, allStyle]}>
      <NebulaLiquidView style={StyleSheet.absoluteFill} mode={0} progress={done ? 1 : progress} radius={radius} seed={seed} still={still} />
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
