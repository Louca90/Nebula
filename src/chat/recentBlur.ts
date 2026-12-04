import { readJson, useCoupleVersion, writeJson } from '../couple/store';

// Nébula, « Flouter les médias récents » (Réglages → Confidentialité) : les miniatures de la carte des
// médias partagés (Nous) sont floutées. Le flou ne part qu'en ouvrant un média (celui-là) ou en
// affichant toute la galerie. Gardé sur ce téléphone.
const KEY = 'app.blurRecentMedia';

export const recentBlurEnabled = () => readJson<boolean>(KEY, false);

export function setRecentBlurEnabled(value: boolean) {
  writeJson(KEY, value);
}

export function useRecentBlur() {
  useCoupleVersion();
  return recentBlurEnabled();
}
