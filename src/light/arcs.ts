import { LIGHTS, type LightColor } from '../tones';

// La lumière de la planche « Une seule lumière pour toute l'app » : un arc, huit nombres.
// [x, y, angle de sa normale (degrés), courbure, épaisseur dehors, épaisseur dedans, longueur, force]
// Les longueurs sont en largeurs d'écran. Courbure 0 : une bande ; petite : un horizon ; grande : un anneau.
// On passe donc de l'une à l'autre sans coupure.
export type Arc = readonly [number, number, number, number, number, number, number, number];

const rad = (degrees: number) => (degrees * Math.PI) / 180;

// Éteinte, au-dessus de l'écran.
export const OFF: Arc = [0.5, -0.4, -90, 0.2, 0.1, 0.1, 0.5, 0];

// Un horizon : l'arc posé sous un grand signe. y en largeurs d'écran.
export const horizon = (y: number): Arc => [0.5, y, -90, 0.55, 0.25, 0.035, 0.85, 1];

// Un anneau (ou un morceau d'anneau) de centre (0,5 ; cy) : length, sa demi-longueur ; angle, son milieu.
export function ring(cy: number, r: number, length = 3, strength = 0.9, angle = -90): Arc {
  return [0.5 + r * Math.cos(rad(angle)), cy + r * Math.sin(rad(angle)), angle, 1 / r, 0.055, 0.085, length, strength];
}

// Le fin anneau autour du déclencheur de l'appareil photo.
export function shutterRing(cy: number, length: number, strength = 1, angle = -90, r = 0.142): Arc {
  return [0.5 + r * Math.cos(rad(angle)), cy + r * Math.sin(rad(angle)), angle, 1 / r, 0.026, 0.026, length, strength];
}

// Un morceau de l'horizon posé à y, tourné de `angle` : l'horizon partagé entre deux personnes.
export function onHorizon(y: number, angle: number, length: number, strength: number): Arc {
  const r = 1 / 0.55;
  return [0.5 + r * Math.cos(rad(angle)), y + r + r * Math.sin(rad(angle)), angle, 0.55, 0.24, 0.035, length, strength];
}

// Un nouvel arc, quelques nombres changés (par leur rang).
export function alter(arc: Arc, changes: Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6 | 7, number>>): Arc {
  return arc.map((value, index) => changes[index as 0] ?? value) as unknown as Arc;
}

// --- La respiration : six nombres par mouvement, joués par la vue native (NebulaLightView.breathe) ---

// Le nombre visé : son rang dans l'arc ; MINE pour la première lumière, HERS pour la seconde.
export const X = 0, Y = 1, ANGLE = 2, CURVE = 3, OUTER = 4, INNER = 5, LENGTH = 6, FORCE = 7;
export const HERS = 8;

export const sway = (target: number, size: number, period: number, phase = 0) => [target, 0, size, period, phase, 0];
export const pulse = (target: number, part: number, period: number, phase = 0) => [target, 1, part, period, phase, 0];
export const rise = (target: number, size: number, period: number, from: number, to: number) => [target, 2, size, period, from, to];
// Tourne autour du point (cx, cy), en degrés par seconde.
export const orbit = (light: 0 | 8, degrees: number, cx: number, cy: number) => [light, 3, degrees, cx, cy, 0];
export const withEnergy = (target: number, size: number) => [target, 4, size, 0, 0, 0];
export const byEnergy = (target: number, part: number) => [target, 5, part, 0, 0, 0];
export const withGift = (target: number, size: number) => [target, 6, size, 0, 0, 0];
export const withVoice = (target: number, size: number) => [target, 7, size, 0, 0, 0];

// L'horizon qui respire (accueil, Nos dates).
export const breath = (k = 1) => [...sway(X, 0.05 * k, 13), ...sway(Y, 0.014 * k, 9), ...sway(ANGLE, 2.2 * k, 13), ...pulse(OUTER, 0.24, 9), ...pulse(FORCE, 0.12, 9)];

// --- Le reflet qui court sur la lumière : huit nombres ---

// Passe d'un bout à l'autre de la lumière, puis disparaît jusqu'au tour suivant.
export const passing = (period: number, half: number) => [1, period, 0.2, 0.62, -half, 3 * half, 0.05, 0.8];
export const sweep = (period: number, width: number, strength: number, from: number, by: number, start: number, end: number) => [1, period, width, strength, from, by, start, end];
// Va d'un bout à l'autre et revient.
export const shuttle = (period: number, width: number, strength: number, half: number) => [2, period, width, strength, half, 0, 0, 0];
// Avance toujours (per : largeurs d'écran par seconde ; 0 : posé là).
export const running = (width: number, strength: number, from: number, per: number) => [3, 1, width, strength, from, per, 0, 0];
// Part, parcourt `by` en `seconds`, puis attend `pause` secondes.
export const comet = (seconds: number, width: number, strength: number, by: number, pause: number) => [4, seconds, width, strength, by, pause, 0, 0];

// --- Ce qu'une page demande à la lumière ---

export type Light = {
  arc: Arc;
  // La lumière de l'autre (Pense à toi, l'horizon partagé).
  other?: Arc;
  color?: LightColor;
  otherColor?: LightColor;
  idle?: number[];
  glint?: number[];
  speed?: number;
  energy?: number;
  // D'où partent les anneaux, en largeurs d'écran.
  center?: [number, number];
};

export const lightColors = (light: Light) => [...LIGHTS[light.color ?? 'violet'], ...LIGHTS[light.otherColor ?? 'rose']];
export const lightArcs = (light: Light) => [...light.arc, ...(light.other ?? OFF)];

// --- Les pages de lecture (réglages, médias, demandes…) ---
// Une lumière plus douce, dans un coin ou au ras du bas, pour ne pas gêner la lecture. Chaque page a sa place :
// passer de l'une à l'autre la fait voyager.
const calm = (arc: Arc): Light => ({ arc, idle: [...sway(X, 0.05, 14), ...pulse(FORCE, 0.2, 9)], speed: 0.1 });
const LEFT = (y: number): Arc => [0.02, y, -35, 0.35, 0.34, 0.34, 0.75, 0.55];
const RIGHT = (y: number): Arc => [0.98, y, -145, 0.35, 0.34, 0.34, 0.75, 0.55];
export const QUIET = {
  reglages: calm(RIGHT(0.02)),
  permissions: calm(LEFT(0.12)),
  apparence: calm(LEFT(0.02)),
  notifications: calm(RIGHT(0.3)),
  confidentialite: calm(LEFT(0.35)),
  sauvegarde: calm(RIGHT(0.2)),
  misesAJour: calm(LEFT(0.2)),
  stockage: calm(RIGHT(0.4)),
  serveurs: calm(LEFT(0.5)),
  diagnostic: calm(RIGHT(0.55)),
  demandes: calm(LEFT(0.1)),
  medias: calm(RIGHT(0.1)),
} satisfies Record<string, Light>;
