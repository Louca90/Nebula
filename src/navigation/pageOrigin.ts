// Planche 02 : une page naît de la ligne touchée et s'y replie au retour. La ligne note sa place juste
// avant d'ouvrir la page ; la navigation la reprend pour la page qui arrive (et l'oublie si aucune page
// ne s'ouvre dans la foulée).
export type PageOrigin = { x: number; y: number; width: number; height: number };

const FRESH_MS = 600;
let pending: { origin: PageOrigin; at: number } | null = null;

export function setPageOrigin(origin: PageOrigin) {
  pending = { origin, at: Date.now() };
}

export function takePageOrigin(now = Date.now()): PageOrigin | null {
  const taken = pending && now - pending.at <= FRESH_MS ? pending.origin : null;
  pending = null;
  return taken;
}

type Measurable = { measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void } | null;

// Mesure la vue touchée, note sa place, puis ouvre la page.
export function openFrom(view: Measurable, open: () => void) {
  if (!view) {
    open();
    return;
  }
  view.measureInWindow((x, y, width, height) => {
    if (width > 0 && height > 0) setPageOrigin({ x, y, width, height });
    open();
  });
}

// Où en est la page, de 0 (repliée dans sa ligne) à 1 (plein écran) : échelle, décalage et coins.
export function originFrame(origin: PageOrigin, screen: { width: number; height: number }, open: number) {
  'worklet';
  const closed = Math.max(0.2, Math.min(1, origin.width / screen.width));
  const scale = closed + (1 - closed) * open;
  const dx = (origin.x + origin.width / 2 - screen.width / 2) * (1 - open);
  const dy = (origin.y + origin.height / 2 - screen.height / 2) * (1 - open);
  return { scale, dx, dy, radius: 32 * (1 - open) };
}
