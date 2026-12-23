// Une couleur par type d'action : violet l'action principale, rouge supprimer ou bloquer, vert accepter,
// appeler ou réussi, bleu partager ou télécharger, rose l'amour, gris le neutre.
// Ce sont aussi les couleurs de la lumière unique (planche « Une seule lumière pour toute l'app ») : sombre,
// moyenne, claire, et la couleur du bout de la lumière.
export type Tone = 'violet' | 'rouge' | 'vert' | 'bleu' | 'rose' | 'gris';
export type LightColor = Tone;

const COLORS: Record<Tone, readonly string[]> = {
  violet: ['#1B1038', '#5B34C9', '#A98BF5', '#C04FD0'],
  rose: ['#2C0D1F', '#B03A6E', '#F09AB5', '#A54FD6'],
  bleu: ['#0B1836', '#2A62CC', '#86B4F7', '#5B4BE0'],
  rouge: ['#2C0A0C', '#B3262E', '#EE7A72', '#B3262E'],
  vert: ['#06231A', '#157A50', '#74D6A4', '#2C9DA8'],
  gris: ['#17161A', '#3B3841', '#A6A3AD', '#5A5663'],
};

const toRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

// Pour les vues natives : douze nombres de 0 à 1.
export const LIGHTS = Object.fromEntries(Object.entries(COLORS).map(([name, colors]) => [name, colors.flatMap(toRgb)])) as Record<Tone, number[]>;

// La couleur pleine d'un ton (un bouton, un petit point) et sa version claire (texte, icône).
export const toneSolid = (tone: Tone) => COLORS[tone][1];
export const toneLight = (tone: Tone) => COLORS[tone][2];
