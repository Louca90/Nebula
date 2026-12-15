// Planche 06 : le rail de durée qui sort du bouton Position. Les crans sont empilés au-dessus du doigt,
// le premier à RAIL_FIRST points, puis tous les RAIL_STEP points.
export const RAIL_FIRST = 64;
export const RAIL_STEP = 60;
// Sous cette hauteur, le doigt est encore sur le bouton : lâcher annule.
export const RAIL_CANCEL = 30;

// Le cran visé quand le doigt est monté de `rise` points (rise > 0 vers le haut), ou null.
export function railStop(rise: number, count: number): number | null {
  if (count <= 0 || rise < RAIL_CANCEL) return null;
  return Math.min(count - 1, Math.max(0, Math.round((rise - RAIL_FIRST) / RAIL_STEP)));
}

// La hauteur du cran `index` au-dessus du point d'appui.
export function railHeight(index: number) {
  return RAIL_FIRST + index * RAIL_STEP;
}
