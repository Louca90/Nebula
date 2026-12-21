// Une couleur par type d'action (planche « Boutons vivants ») : violet l'action principale, rouge supprimer
// ou bloquer, vert accepter, appeler ou réussi, bleu partager ou télécharger, rose l'amour, gris le neutre.
// Chaque ton est une palette de cinq couleurs, du plus sombre au plus clair, pour le dégradé qui coule.
export type Tone = 'violet' | 'rouge' | 'vert' | 'bleu' | 'rose' | 'gris';

const PALETTES: Record<Tone, readonly string[]> = {
  violet: ['#1C0D45', '#5B2AD6', '#9C72FF', '#E07BF0', '#FFC2A0'],
  rouge: ['#2A0408', '#8E0F1F', '#D91F2A', '#F5433A', '#FF7D63'],
  vert: ['#04231C', '#0A6B4C', '#14A86C', '#4FCF8C', '#9DEAB0'],
  bleu: ['#06143A', '#1747B8', '#2F7FF0', '#5FB0FF', '#9AD4FF'],
  rose: ['#350A2C', '#A31C66', '#EE4F8E', '#FF86A2', '#FFAE9C'],
  gris: ['#121116', '#34313C', '#56515F', '#77717F', '#9A94A4'],
};

const toRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

// Pour la vue native : quinze nombres de 0 à 1.
export const toneRgb = Object.fromEntries(Object.entries(PALETTES).map(([tone, colors]) => [tone, colors.flatMap(toRgb)])) as Record<Tone, number[]>;

// La couleur pleine d'un ton (le fond avant que le dégradé soit prêt, un petit point) et sa version claire (texte).
export const toneSolid = (tone: Tone) => PALETTES[tone][1];
export const toneMid = (tone: Tone) => PALETTES[tone][2];
export const toneLight = (tone: Tone) => PALETTES[tone][3];
