import { backgroundSleep } from '../../modules/pear-native';

// Nébula : une requête restée sans réponse (réseau changé en route, Wi-Fi → 4G) attendait sans fin :
// le message gardait son push « en cours » et ne repartait pas. Elle est abandonnée au bout de `ms`
// (attente native : elle tourne aussi écran éteint), et l'appelant réessaie comme après une erreur.
export async function fetchWithin(ms: number, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  let finished = false;
  backgroundSleep(ms)
    .then(() => {
      if (!finished) controller.abort();
    })
    .catch(() => undefined);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    finished = true;
  }
}
