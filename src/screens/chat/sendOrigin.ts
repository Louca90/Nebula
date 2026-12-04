import { Rect } from './types';

// Animation d'envoi : la barre de saisie note où se trouvait le champ au moment d'appuyer sur
// « Envoyer » ; la bulle du message qui vient de partir s'y place puis glisse jusqu'à sa place dans
// le fil. La position ne sert qu'une fois, et seulement juste après l'appui.
const FRESH_MS = 1500;

let origin: { rect: Rect; at: number } | null = null;

export function setSendOrigin(rect: Rect) {
  origin = { rect, at: Date.now() };
}

export function takeSendOrigin(): Rect | null {
  const taken = origin;
  origin = null;
  return taken && Date.now() - taken.at < FRESH_MS ? taken.rect : null;
}
