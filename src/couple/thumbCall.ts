// Nébula, « Pouce contre pouce » : poser son pouce prévient l'autre par une notification (elle ouvre
// Pense à toi), pour qu'il vienne poser le sien. Pas plus d'un appel par minute, et pas de notification
// chez celui qui est déjà sur l'écran Pense à toi (il voit le pouce arriver en direct).

export const THUMB_CALL_EVERY_MS = 60 * 1000;
// Au-delà, l'appel reçu est trop vieux (push en retard) : plus de notification, et elle s'efface seule.
export const THUMB_CALL_FRESH_MS = 2 * 60 * 1000;

let lastCall = 0;
export function shouldCallThumb(now: number): boolean {
  if (now - lastCall < THUMB_CALL_EVERY_MS) return false;
  lastCall = now;
  return true;
}

let penseOpen = 0;
export function setPenseOpen(open: boolean) {
  penseOpen = Math.max(0, penseOpen + (open ? 1 : -1));
}
export const isPenseOpen = () => penseOpen > 0;

export function isFreshThumbCall(at: number, now: number): boolean {
  return now - at < THUMB_CALL_FRESH_MS && at <= now + 60 * 1000;
}
