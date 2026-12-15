// Planche 10 : le fil entre vous deux, tracé sur la carte. Une courbe douce (Bézier quadratique) d'une
// position à l'autre : le point de contrôle s'écarte du milieu de 18 % de la longueur, sur le côté, pour
// que le fil « pende » au lieu d'être une règle. Coordonnées [longitude, latitude].
export type LngLat = [number, number];

export function threadLine(a: LngLat, b: LngLat, steps = 32, sag = 0.18): LngLat[] {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  // La perpendiculaire, toujours du même côté (vers le bas de l'écran pour un fil horizontal).
  const flip = dx >= 0 ? 1 : -1;
  const cx = mx + dy * sag * flip;
  const cy = my - dx * sag * flip;
  const line: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    line.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]]);
  }
  return line;
}

// Le milieu du fil (là où se pose la distance).
export function threadMiddle(a: LngLat, b: LngLat, sag = 0.18): LngLat {
  const line = threadLine(a, b, 2, sag);
  return line[1];
}

// Les bornes qui contiennent les deux positions : [ouest, sud, est, nord].
export function boundsOf(a: LngLat, b: LngLat): [number, number, number, number] {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}
