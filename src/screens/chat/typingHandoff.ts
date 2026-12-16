// Les points « écrit… » deviennent la réponse (planche « Conversation ») : tant que la bulle des points
// est à l'écran, ou juste après qu'elle s'est effacée, le prochain message reçu naît à sa place, petit
// comme elle, puis s'ouvre en bulle. L'information ne sert qu'une fois.
const FRESH_MS = 1500;

let showing = false;
let hiddenAt = 0;

export function markDots(visible: boolean) {
  if (visible) showing = true;
  else if (showing) {
    showing = false;
    hiddenAt = Date.now();
  }
}

export function takeFromDots(): boolean {
  const fresh = showing || Date.now() - hiddenAt < FRESH_MS;
  showing = false;
  hiddenAt = 0;
  return fresh;
}
