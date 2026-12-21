import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { NebulaLiquidView } from '../../modules/pear-native/liquid';
import { toneRgb, type Tone } from '../tones';

// Les dégradés vivants des planches, calculés en direct (NebulaLiquidView), qui remplissent leur parent.
// sheen : la version des boutons, avec son reflet clair en haut. tone : la couleur de l'action. look : le
// dessin (encre pour la musique, horizon pour la question du matin, marbre pour les dates, tourbillon pour
// Pense à toi, éclipse pour le verrou). unit : la taille du motif en points, pour un bouton qui grandit.
const LOOKS = { liquide: 9, encre: 4, horizon: 5, marbre: 6, tourbillon: 7, eclipse: 8 } as const;
export type Look = keyof typeof LOOKS;

type LiquidProps = { sheen?: boolean; radius?: number; seed?: number; tone?: Tone; look?: Look; unit?: number };

export function LiquidFill({ sheen = false, radius = 0, seed = 0, tone = 'violet', look, unit = 0 }: LiquidProps) {
  const still = useReducedMotion();
  const mode = look ? LOOKS[look] : sheen ? 3 : 2;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <NebulaLiquidView style={StyleSheet.absoluteFill} mode={mode} radius={radius} seed={seed} still={still} palette={toneRgb[tone]} unit={unit} />
    </View>
  );
}

// Un grand chiffre rempli par le dégradé (planche « Grand chiffre »). Lu comme un texte par TalkBack.
export function LiquidText({ text, width, height, tone = 'violet', look = 'liquide' }: { text: string; width: number; height: number; tone?: Tone; look?: Look }) {
  const still = useReducedMotion();
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={text} style={{ width, height }}>
      <NebulaLiquidView style={StyleSheet.absoluteFill} mode={LOOKS[look]} text={text} lift={0.18} still={still} palette={toneRgb[tone]} unit={height} />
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
