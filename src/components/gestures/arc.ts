// Planche 03 : les réactions sortent en arc au-dessus du doigt. Les positions sont fixes autour du
// point d'appui ; le doigt choisit la plus proche, à moins de ARC_PICK points.
export const ARC_PICK = 46;

export function arcOffsets(count: number, radius = 92) {
  // De la gauche vers la droite, sur un demi-cercle ouvert vers le haut (de 200° à 340°).
  return Array.from({ length: count }, (_, index) => {
    const angle = ((200 + (count === 1 ? 70 : (140 * index) / (count - 1))) * Math.PI) / 180;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  });
}

export function arcIndex(dx: number, dy: number, offsets: { x: number; y: number }[], pick = ARC_PICK): number | null {
  let best: number | null = null;
  let bestDistance = pick;
  offsets.forEach((point, index) => {
    const distance = Math.hypot(dx - point.x, dy - point.y);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}
