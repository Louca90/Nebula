// Planche 08 : la roue des humeurs. Les humeurs sont rangées en cercle à partir du haut, dans le sens
// des aiguilles d'une montre ; le doigt choisit celle dont l'angle est le plus proche du sien.

export const WHEEL_RADIUS = 104;
// Au centre (moins de cette distance) et loin autour (plus que l'autre), rien n'est choisi.
export const WHEEL_DEAD_ZONE = 36;
export const WHEEL_REACH = WHEEL_RADIUS + 46;
// Le bouton est dans un coin : la roue s'ouvre plus bas que le doigt, qui part donc de l'extérieur.
export const WHEEL_DROP = 130;

// Décalage (x, y) de la case `index` sur `count` par rapport au centre de la roue.
export function wheelOffset(index: number, count: number, radius = WHEEL_RADIUS) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

// La case visée par un doigt décalé de (dx, dy) depuis le centre, ou null au centre et hors de la roue.
export function wheelIndex(dx: number, dy: number, count: number): number | null {
  const distance = Math.hypot(dx, dy);
  if (count <= 0 || distance < WHEEL_DEAD_ZONE || distance > WHEEL_REACH) return null;
  const step = (2 * Math.PI) / count;
  const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
  return Math.round(fromTop / step) % count;
}

// Garde la roue entière à l'écran : son centre reste à `margin` du bord.
export function clampCenter(value: number, size: number, margin = WHEEL_RADIUS + 44) {
  if (size <= margin * 2) return size / 2;
  return Math.min(size - margin, Math.max(margin, value));
}

// Le centre de la roue pour un doigt posé en (x, y).
export function wheelCenter(x: number, y: number, width: number, height: number) {
  return { x: clampCenter(x, width), y: clampCenter(y + WHEEL_DROP, height) };
}
