import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Appearance, ImageStyle, StyleSheet, TextStyle, ViewStyle } from 'react-native';

import { getSetting, setSetting } from './chat/database';
import { log } from './log';

// Toutes les couleurs et tailles de l'app, au même endroit. Les écrans lisent la palette du thème
// courant avec useColors() et leurs styles avec createStyles() : rien n'est écrit en dur ailleurs.
export type Palette = {
  scheme: 'light' | 'dark';
  background: string;
  surface: string;
  // Ce qui flotte au-dessus du fond (barre du bas, menus, saisie, popups) et sa partie active.
  elevated: string;
  elevatedActive: string;
  border: string;
  text: string;
  textMuted: string;
  // Texte et pistes posés sur un fond sombre (bulle foncée, visionneuse, caméra), quel que soit le thème.
  onDarkMuted: string;
  onDarkTrack: string;
  overlay: string;
  selectionDim: string;
  disabled: string;
  danger: string;
  // Fond doux d'une action destructrice (pastille d'icône d'un dialogue).
  dangerSoft: string;
  // Bouton principal : fond de la couleur du texte, libellé de la couleur du fond.
  accent: string;
  onAccent: string;
  // Couleur signature : boutons principaux, pastilles, anneaux. Jamais en fond d'écran.
  signature: string;
  onSignature: string;
  // Petits indicateurs (anneau « en ligne », point, coche « vérifié »).
  signatureStrong: string;
  shadow: string;
  // Icônes et texte posés sur une photo ou une vidéo : toujours blancs.
  onMedia: string;
  // Bulles par défaut, quand la conversation n'a pas de couleur choisie.
  bubbleMine: string;
  bubbleTheirs: string;
};

const light: Palette = {
  scheme: 'light',
  background: '#FFFFFF',
  surface: '#F5F5F5',
  elevated: '#FFFFFF',
  elevatedActive: '#F0F0F0',
  border: '#E8E8E8',
  text: '#000000',
  textMuted: '#6B6B6B',
  onDarkMuted: '#B8B8B8',
  onDarkTrack: '#4A4A4A',
  overlay: 'rgba(0, 0, 0, 0.55)',
  selectionDim: 'rgba(0, 0, 0, 0.12)',
  disabled: '#C4C4C4',
  danger: '#C62828',
  dangerSoft: '#FCE8E6',
  accent: '#000000',
  onAccent: '#FFFFFF',
  signature: '#E6EFCB',
  onSignature: '#000000',
  signatureStrong: '#9DB84A',
  shadow: 'rgba(0, 0, 0, 0.14)',
  onMedia: '#FFFFFF',
  bubbleMine: '#000000',
  bubbleTheirs: '#F5F5F5',
};

// Nébula : la palette des planches Elvira (noir violacé, lilas), seul thème de l'app.
const dark: Palette = {
  scheme: 'dark',
  background: '#0B0B0C',
  surface: '#17161A',
  elevated: '#232127',
  elevatedActive: '#36333C',
  border: '#2A282F',
  text: '#F2F2F0',
  textMuted: '#A6A3AD',
  onDarkMuted: '#B8B8B8',
  onDarkTrack: '#4A4A4A',
  overlay: 'rgba(0, 0, 0, 0.7)',
  selectionDim: 'rgba(0, 0, 0, 0.45)',
  disabled: '#4A4A4A',
  danger: '#FF8A7E',
  dangerSoft: '#2A1617',
  accent: '#F2F2F0',
  onAccent: '#0B0B0C',
  signature: '#2A2433',
  onSignature: '#E6DDF5',
  signatureStrong: '#B9A3E3',
  shadow: 'rgba(0, 0, 0, 0.6)',
  onMedia: '#FFFFFF',
  bubbleMine: '#F2F2F0',
  bubbleTheirs: '#232029',
};

// Couleurs qui ne changent jamais avec le thème : le contenu des photos et de l'éditeur, les dessins
// (flamme, cœur, aperçu des filtres), le QR code. Les autres fichiers n'écrivent aucune couleur en dur.
export const fixed = {
  white: '#FFFFFF',
  black: '#000000',
  // Éditeur : voiles de température posés sur la vidéo, tampons « pellicule ».
  warmTint: '#FF8A00',
  coolTint: '#0A6CFF',
  filmOrange: '#FF8A1F',
  filmGlow: '#C8320A',
  // Stockage : une couleur par type de média, distinctes aussi en clarté.
  storage: { image: '#B9A3E3', video: '#4F9DB5', audio: '#8C7CD6', file: '#D9B45F' },
  // Appareil photo : boutons gris sur le fond noir sous l'aperçu, onglet inactif.
  cameraSurface: '#1C1C1F',
  cameraIdle: '#6E6E73',
  // Filtre Batterie : niveau bas.
  batteryLow: '#FF5A4F',
  // Couleurs proposées pour le texte et le pinceau de l'éditeur.
  editorTextColors: ['#FFFFFF', '#000000', '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#00C7BE', '#007AFF', '#AF52DE', '#FF2D92'],
  // Cœur du double appui.
  heart: '#FF6B8A',
  heartSoft: 'rgba(255, 107, 138, 0.16)',
  // Le voile sombre derrière un menu de geste (roue des humeurs).
  scrim: 'rgba(0, 0, 0, 0.55)',
  // Le vinyle de la ligne Musique : disque noir, sillons à peine visibles, pochette vide lilas foncé.
  vinyl: '#111111',
  vinylGroove: 'rgba(255, 255, 255, 0.12)',
  cardSolid: '#2A2040',
  // La lanterne d'une pensée : halo doré, cœur clair.
  lanternGlow: 'rgba(244, 196, 120, 0.55)',
  lanternCore: '#FFE6B8',
  // Les pétales du jumelage.
  petalPink: '#F4B6C8',
  // Le rail de durée du bouton Position.
  railTrack: 'rgba(255, 255, 255, 0.18)',
  // La pastille « en direct » de la carte.
  liveGreen: '#7CE3A0',
  liveGreenSoft: 'rgba(20, 60, 38, 0.92)',
  // Petit paysage qui montre l'effet des filtres, et son fond.
  scene: { sky: '#7FBDF0', sun: '#FFC93C', cloud: '#FFFFFF', hill: '#7CC36A', hillDark: '#2E8B4A', house: '#E5483B' },
  filterStripBackground: '#1C1C1E',
  // Barre des onglets (planche « Nébula · onglets ») : voile sur le flou, filet intérieur, ombre, et la couleur
  // pleine quand le flou n'est pas possible (Android 11 et moins).
  tabBarTint: 'rgba(28, 22, 40, 0.38)',
  tabBarEdge: 'rgba(255, 255, 255, 0.08)',
  tabBarShadow: 'rgba(0, 0, 0, 0.35)',
  tabBarFallback: 'rgba(20, 16, 28, 0.94)',
  // Planches Elvira : surfaces posées sur les fonds à grain (sombres, un peu transparentes, sans flou).
  card: '#17161A',
  tile: '#232127',
  cardText: '#E5E5E7',
  lilac: '#B9A3E3',
  lilacDeep: '#5B3FA0',
  // Pastille d'un sélecteur à onglets (planches « Médias », « Réglages »).
  segment: '#2E2E33',
  // Boutons sur fond à grain (planche « Boutons ») : Grain lilas et Fumé sombre.
  grainButton: '#E6DDF5',
  onGrainButton: '#241645',
  smokeButton: '#232127',
  // Planche « Interactions » : la lueur sous le doigt sur les boutons sombres, le fond qui s'éveille
  // sous une carte, le reflet qui traverse un bouton au lâcher, et l'ombre des ronds d'appel.
  pressGlow: '#D9CCF7',
  wake: 'rgba(185, 163, 227, 0.1)',
  dropShadow: 'rgba(0, 0, 0, 0.5)',
  // Planche « Dégradés vivants » : le centre sombre qui recule pendant un envoi, et la pilule lumineuse
  // (liseré clair, lueur violette fixe, texte blanc).
  liquidDark: '#0E0B13',
  liquidEdge: 'rgba(255, 255, 255, 0.5)',
  liquidGlow: 'rgba(124, 82, 240, 0.55)',
  liquidText: 'rgba(30, 10, 70, 0.45)',
  // Planche « Boutons vivants » : la fenêtre en pleine couleur (voile sombre vers le bas pour lire le texte,
  // texte secondaire, bouton discret), et la piste d'un anneau posé sur un dégradé.
  windowVeil: '#0A0414',
  windowText: 'rgba(255, 255, 255, 0.86)',
  onLiquidSoft: 'rgba(255, 255, 255, 0.2)',
  onLiquidPressed: 'rgba(255, 255, 255, 0.34)',
  // Texte secondaire clair des planches, pistes et pastilles (pouce contre pouce).
  mutedLight: '#A1A1A6',
  thumbTrack: '#2A2A2E',
  thumbFace: '#232327',
  onSignatureSoft: '#E6DDF5',
  // Appareil photo : le rail des onglets Photo / Vidéo et l'onglet choisi.
  segmentTrack: '#1E1A24',
  segmentOn: '#2A2433',
  // L'ombre du texte des vignettes Ambiance.
  stampShadow: 'rgba(0, 0, 0, 0.35)',
  ringTrack: '#26262A',
  transparent: 'transparent',
  hairline: 'rgba(255, 255, 255, 0.07)',
  frost: 'rgba(255, 255, 255, 0.09)',
  frostEdge: 'rgba(255, 255, 255, 0.12)',
  musicShade: '#0B0910',
  // Verrou : le capteur d'empreinte et ses arcs au repos.
  sensor: 'rgba(255, 255, 255, 0.07)',
  ridgeIdle: 'rgba(255, 255, 255, 0.18)',
  // Appel audio (planche « Appel ») : boutons au repos, translucides sur le fond à grain.
  callButton: '#232127',
  // Texte secondaire posé sur les fonds à grain (planche « Bienvenue »).
  cardTextSoft: '#DCD5E8',
  // Planche « Une seule lumière » : les gris des surfaces, du plus sombre au plus clair, et les textes.
  light: {
    surface: '#17161A',
    // Une carte posée sur la lumière de l'accueil : elle la laisse deviner.
    veil: 'rgba(22, 19, 29, 0.8)',
    raised: '#232127',
    small: '#1E1C21',
    sheetButton: '#36333C',
    bar: 'rgba(23, 22, 26, 0.95)',
    ink: '#F2F2F0',
    onInk: '#121114',
    soft: '#A6A3AD',
    label: '#D6D3DC',
    idle: '#85818D',
    line: 'rgba(255, 255, 255, 0.07)',
    lilac: '#B9A3E3',
    pale: '#E6DDF5',
    onPale: '#241645',
    dot: 'rgba(255, 255, 255, 0.22)',
    glass: 'rgba(18, 14, 28, 0.6)',
    thumb: 'rgba(27, 25, 31, 0.95)',
    face: '#3A3150',
    ring: '#A98BF5',
    duo: '#6A45CF',
    dayDot: 'rgba(255, 255, 255, 0.4)',
    onFace: '#E9E0FB',
    recording: '#D8363F',
    hangUp: '#C22F36',
    switchOn: '#7450D8',
    switchOff: '#2D2B32',
  },
  // Nébula, suivi du cycle : un rose poudré (plus doux que le cœur des réactions) pour les règles, le
  // lilas des planches pour la fertilité. Texte sombre lisible sur le rose plein.
  // Création d'un sticker : le voile posé hors du contour (noir violacé des planches).
  stickerDim: 'rgba(11, 9, 20, 0.72)',
  cycle: {
    period: '#E8A3B5',
    periodSoft: 'rgba(232, 163, 181, 0.16)',
    onPeriod: '#1A0F14',
    fertile: 'rgba(185, 163, 227, 0.2)',
    ovulation: '#B9A3E3',
  },
};

// --- Choix du thème : suit le système, ou forcé clair / sombre (réglage du profil) ---

export type ThemePreference = 'auto' | 'light' | 'dark';
const SETTING_KEY = 'theme';

let preference: ThemePreference | null = null;
// Avant la lecture du réglage (base pas encore ouverte), on suit le système.
// Nébula n'a qu'un thème, sombre : les planches n'existent qu'en sombre.
let palette: Palette = dark;
const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  if (preference) return preference;
  try {
    const saved = getSetting(SETTING_KEY);
    preference = saved === 'light' || saved === 'dark' ? saved : 'auto';
  } catch (e) {
    log.warn('thème', e);
    preference = 'auto';
  }
  return preference;
}

// `changed` : le choix lui-même a changé (Automatique → Sombre peut garder la même palette).
function update(changed = false) {
  readPreference();
  const next = dark;
  if (next === palette && !changed) return;
  palette = next;
  listeners.forEach((listener) => listener());
}

Appearance.addChangeListener(() => update());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Appelé au démarrage, une fois la base ouverte.
export function loadTheme() {
  update(true);
}

export function themePreference() {
  return readPreference();
}

export function setThemePreference(next: ThemePreference) {
  preference = next;
  setSetting(SETTING_KEY, next);
  update(true);
}

export function useColors(): Palette {
  return useSyncExternalStore(subscribe, () => palette);
}

// Le thème sombre est affiché (préférence ou réglage d'Android) : la carte prend son style sombre.
export function useIsDark(): boolean {
  return useSyncExternalStore(subscribe, () => palette === dark);
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, () => readPreference());
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

// --- Taille du texte : 4 crans (réglage des Paramètres), appliquée aux styles de createStyles ---

export const TEXT_SCALES = [1, 1.12, 1.25, 1.4] as const;
const TEXT_SCALE_KEY = 'text_scale';
let scaleIndex: number | null = null;
const scaleListeners = new Set<() => void>();

export function textScaleIndex(): number {
  if (scaleIndex !== null) return scaleIndex;
  try {
    const saved = Number(getSetting(TEXT_SCALE_KEY));
    scaleIndex = Number.isInteger(saved) && saved >= 0 && saved < TEXT_SCALES.length ? saved : 0;
  } catch (e) {
    log.warn('taille du texte', e);
    scaleIndex = 0;
  }
  return scaleIndex;
}

export function setTextScaleIndex(next: number) {
  scaleIndex = next;
  setSetting(TEXT_SCALE_KEY, next === 0 ? null : String(next));
  scaleListeners.forEach((listener) => listener());
}

function subscribeScale(listener: () => void) {
  scaleListeners.add(listener);
  return () => {
    scaleListeners.delete(listener);
  };
}

export function useTextScaleIndex(): number {
  return useSyncExternalStore(subscribeScale, textScaleIndex);
}

function scaleText<T extends NamedStyles<T>>(styles: T, scale: number): T {
  if (scale === 1) return styles;
  const out: Record<string, unknown> = {};
  for (const [name, style] of Object.entries(styles) as [string, Record<string, unknown>][]) {
    const next = { ...style };
    if (typeof next.fontSize === 'number') next.fontSize = Math.round(next.fontSize * scale * 2) / 2;
    if (typeof next.lineHeight === 'number') next.lineHeight = Math.round(next.lineHeight * scale * 2) / 2;
    out[name] = next;
  }
  return out as T;
}

// La police de la planche « Une seule lumière » (Host Grotesk, voir plugins/with-app-font.js) : posée sur
// chaque style de texte qui n'en demande pas une autre. Les graisses 800 et 900 prennent la plus forte.
export const FONT = 'HostGrotesk';
function withFont<T extends NamedStyles<T>>(styles: T): T {
  const out: Record<string, unknown> = {};
  for (const [name, style] of Object.entries(styles) as [string, Record<string, unknown>][]) {
    const text = 'fontSize' in style || 'fontWeight' in style;
    out[name] = text && !('fontFamily' in style) ? { fontFamily: FONT, ...style } : style;
  }
  return out as T;
}

// Comme StyleSheet.create, avec la police de l'app : pour les styles qui ne dépendent pas du thème.
export function textSheet<T extends NamedStyles<T>>(styles: T): T {
  return StyleSheet.create(withFont(styles));
}

// Des styles qui dépendent de la palette, créés une seule fois par thème et par taille de texte.
export function createStyles<T extends NamedStyles<T>>(factory: (colors: Palette) => T) {
  const cache = new Map<Palette, Map<number, T>>();
  return function useStyles(): T {
    const colors = useColors();
    const index = useTextScaleIndex();
    let bySize = cache.get(colors);
    if (!bySize) {
      bySize = new Map();
      cache.set(colors, bySize);
    }
    let styles = bySize.get(index);
    if (!styles) {
      styles = StyleSheet.create(scaleText(withFont(factory(colors)), TEXT_SCALES[index]));
      bySize.set(index, styles);
    }
    return styles;
  };
}

// Caméra, éditeur et visionneuse sont toujours sur fond noir et gardent la même palette quel que soit
// le thème (dessinée pour eux : `background` y est le blanc des icônes, `text` le noir des pastilles).
export function useMediaColors(): Palette {
  return light;
}

export function createMediaStyles<T extends NamedStyles<T>>(factory: (colors: Palette) => T) {
  const styles = StyleSheet.create(withFont(factory(light)));
  return function useStyles(): T {
    return styles;
  };
}

// --- Mouvement ---

// Toutes les durées d'animation, au même endroit. Une seule courbe : démarre vite et se pose
// doucement, sans jamais dépasser (aucun rebond). Si Android a « Supprimer les animations », les
// durées valent 0 : lire `motion.press` etc. au moment de lancer l'animation, pas dans une
// constante de module.
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((value) => {
    reduceMotion = value;
  })
  .catch((e) => log.warn('animations', e));
AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
  reduceMotion = value;
});

const duration = (ms: number) => (reduceMotion ? 0 : ms);

export const motion = {
  // Appui sur un bouton.
  get press() {
    return duration(110);
  },
  // Apparition, changement d'état.
  get small() {
    return duration(180);
  },
  // Passage d'un écran à l'autre.
  get screen() {
    return duration(180);
  },
  // La poire mascotte.
  get mascot() {
    return duration(420);
  },
  // Effet d'appui commun à tous les boutons (src/components/ui.tsx).
  pressScale: 0.97,
  pressOpacity: 0.85,
  get reduced() {
    return reduceMotion;
  },
};

// --- Bulles ---

// Couleurs proposées pour les bulles. Des aplats uniquement.

export type BubblePalette = {
  background: string;
  text: string;
  muted: string;
  track: string;
  // Nébula : ce qui est déjà écouté d'un vocal (planche « Vocal ») : lilas sur une bulle sombre, violet
  // profond sur une bulle claire.
  accent: string;
};

function luminance(hex: string) {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

// Rapport de contraste WCAG entre deux couleurs « #RRGGBB » (1 à 21).
export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Une icône posée sur `background` : la couleur voulue si elle se distingue du fond (contraste d'au moins
// `min`, 2 par défaut : une teinte signature sur fond clair reste telle quelle), sinon noir ou blanc, le plus
// lisible des deux. Jamais noir sur noir, blanc sur blanc ni gris sur gris.
export function inkOn(background: string, preferred: string, min = 2) {
  if (!/^#[0-9a-f]{6}$/i.test(background) || !/^#[0-9a-f]{6}$/i.test(preferred)) return preferred;
  if (contrastRatio(background, preferred) >= min) return preferred;
  return contrastRatio(background, fixed.black) >= contrastRatio(background, fixed.white) ? fixed.black : fixed.white;
}

// Lisibilité du texte, en un seul endroit :
// - sur le fond de l'app : colors.text / colors.textMuted (suivent le thème) ;
// - sur un bouton principal (fond colors.accent) : colors.onAccent ;
// - sur une photo, une vidéo ou un fond d'écran (pastille colors.overlay) : colors.onMedia / colors.onDarkMuted ;
// - sur n'importe quelle autre couleur (bulle personnalisée…) : readableOn(couleur).
//
// Choisit le texte le plus lisible sur cette couleur, avec la formule de contraste des normes
// d'accessibilité (WCAG). Indépendant du thème : seule la couleur du fond compte.
export function readableOn(background: string): BubblePalette {
  const level = luminance(background);
  const whiteWins = 1.05 / (level + 0.05) > (level + 0.05) / 0.05;
  // La piste (bouton du vocal, barres pas encore écoutées, barre de transfert) est le fond de la bulle
  // tiré vers la couleur du texte : elle se détache toujours, sur une bulle claire comme sur une foncée.
  return whiteWins
    ? { background, text: light.background, muted: light.onDarkMuted, track: mix(background, fixed.white, 0.26), accent: fixed.lilac }
    : { background, text: light.text, muted: light.textMuted, track: mix(background, fixed.black, 0.16), accent: fixed.lilacDeep };
}

// Mélange deux couleurs « #RRGGBB » : `amount` = part de la seconde, de 0 à 1.
export function mix(from: string, to: string, amount: number) {
  const channel = (start: number) => {
    const a = parseInt(from.slice(start, start + 2), 16);
    const b = parseInt(to.slice(start, start + 2), 16);
    return Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// Bulle d'un message éphémère : vide, cernée de pointillés de la couleur de la bulle normale. On la
// reconnaît d'un coup d'œil, sans nouvelle couleur. Si la bulle normale se confond avec le fond de
// l'app (bulle reçue par défaut), le contour prend le gris du texte secondaire.
export type EphemeralBubble = BubblePalette & { border: string };

export function ephemeralBubble(base: BubblePalette, colors: Palette): EphemeralBubble {
  return {
    ...readableOn(colors.background),
    muted: colors.textMuted,
    border: contrast(base.background, colors.background) >= 1.6 ? base.background : colors.textMuted,
  };
}

export const bubblePalette = readableOn;

export const spacing = {
  sm: 8,
  md: 16,
  lg: 24,
};

export const radius = {
  sm: 10,
  md: 16,
  lg: 20,
  full: 999,
};
