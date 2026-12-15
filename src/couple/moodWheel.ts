// Planche 08 : la roue des humeurs. Les humeurs sont rangées en cercle à partir du haut, dans le sens
// des aiguilles d'une montre ; le doigt choisit celle dont l'angle est le plus proche du sien.

export const WHEEL_RADIUS = 96;
// Au centre (moins de cette distance), rien n'est choisi : lâcher là annule.
export const WHEEL_DEAD_ZONE = 36;

// Décalage (x, y) de la case `index` sur `count` par rapport au centre de la roue.
export function wheelOffset(index: number, count: number, radius = WHEEL_RADIUS) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

// La case visée par un doigt décalé de (dx, dy) depuis le centre, ou null au centre.
export function wheelIndex(dx: number, dy: number, count: number, deadZone = WHEEL_DEAD_ZONE): number | null {
  if (count <= 0 || Math.hypot(dx, dy) < deadZone) return null;
  const step = (2 * Math.PI) / count;
  const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
  return Math.round(fromTop / step) % count;
}

// Garde la roue entière à l'écran : son centre reste à `margin` du bord.
export function clampCenter(value: number, size: number, margin = WHEEL_RADIUS + 34) {
  if (size <= margin * 2) return size / 2;
  return Math.min(size - margin, Math.max(margin, value));
}
