import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { NebulaLiquidView } from '../../modules/pear-native/liquid';

// Le dégradé liquide à grain de la planche « Dégradés vivants », calculé en direct (NebulaLiquidView), qui
// remplit son parent. sheen : la version des boutons, avec son reflet clair en haut. Tout est dans une seule
// image : plus de vidéo (rectangle noir en quittant un écran) ni de reflet posé dessus (carreau à droite).
export function LiquidFill({ sheen = false, radius = 0, seed = 0 }: { sheen?: boolean; radius?: number; seed?: number }) {
  const still = useReducedMotion();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <NebulaLiquidView style={StyleSheet.absoluteFill} mode={sheen ? 3 : 2} radius={radius} seed={seed} still={still} />
    </View>
  );
}

// Pendant un envoi : le shader de la planche « L'envoi, comme Interference », recopié tel quel et calculé en
// direct (NebulaLiquidView) : le dégradé coule, le grain fourmille, et la lueur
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
