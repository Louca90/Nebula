import { Dimensions } from 'react-native';

// Le dernier endroit touché à l'écran (noté par la racine de l'app, sans gêner les gestes) : une boîte de
// dialogue qui s'ouvre juste après en sort, au lieu de monter du bas (planche « Interactions »).
const FRESH_MS = 1500;
let last = { x: 0, y: 0, at: 0 };

export function noteTouch(x: number, y: number) {
  last = { x, y, at: Date.now() };
}

// Le point touché s'il est récent, sinon le centre bas de l'écran (une boîte ouverte sans appui).
export function recentTouch() {
  if (Date.now() - last.at < FRESH_MS) return { x: last.x, y: last.y };
  const { width, height } = Dimensions.get('window');
  return { x: width / 2, y: height * 0.8 };
}
