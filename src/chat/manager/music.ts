import { AppState } from 'react-native';

import { isSpotifyConnected, refreshMyMusic, spotifyAvailable, Track } from '../../music/spotify';
import { getPartnerKey, removeOutboxEventsWithAction } from '../database';
import { sharedEvent } from '../../couple/shared';
import { ChatCore } from './core';
import { sendEvent } from './outbox';
import { deliverNow } from './wake';

// Nébula, « En écoute » : la demande et la réponse entre les deux téléphones (voir music/spotify.ts).

const ASK_EVERY_MS = 60_000;
let lastAsk = 0;
let lastShared: string | null = null;

const keyOf = (track: Track | null) => (track ? `${track.title}|${track.artist}|${track.playing}` : null);

// Relit Spotify et envoie mon morceau à l'autre s'il a changé (ou toujours, s'il le demande).
export async function shareMyMusic(core: ChatCore, contact: string, always: boolean) {
  if (!spotifyAvailable() || !(await isSpotifyConnected())) return;
  const track = await refreshMyMusic();
  if (!track) return;
  const key = keyOf(track);
  if (!always && key === lastShared) return;
  const event = sharedEvent('music');
  if (!event) return;
  lastShared = key;
  removeOutboxEventsWithAction(contact, 'music');
  sendEvent(core, contact, event);
}

export async function answerMusicAsk(core: ChatCore, contact: string) {
  await shareMyMusic(core, contact, true);
  // App fermée : la réponse part maintenant (direct ou push), avant que la tâche ne se termine.
  if (AppState.currentState !== 'active') await deliverNow(core, contact);
}

// L'app est ouverte : on demande à l'autre (au plus une fois par minute) et on partage le mien.
export function askPartnerMusic(core: ChatCore) {
  const partner = getPartnerKey();
  if (!partner || !spotifyAvailable()) return;
  const now = Date.now();
  if (now - lastAsk >= ASK_EVERY_MS) {
    lastAsk = now;
    removeOutboxEventsWithAction(partner, 'music-ask');
    sendEvent(core, partner, { action: 'music-ask', id: '' });
  }
  core.track(shareMyMusic(core, partner, false));
}
