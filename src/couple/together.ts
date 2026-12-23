import { firstTraceOf } from '../chat/database';
import { log } from '../log';
import { readJson, writeJson } from './store';

// Depuis quand vos deux téléphones sont liés : le plus ancien signe trouvé (la demande acceptée ou le premier
// message), noté une fois pour toutes, car les vieux messages peuvent disparaître ensuite.
const KEY = 'couple.linkedSince';
const DAY = 24 * 3600 * 1000;

export function linkedSince(contact: string, now = Date.now()): number {
  const saved = readJson<{ contact: string; at: number } | null>(KEY, null);
  if (saved?.contact === contact) return saved.at;
  let at = now;
  try {
    at = Math.min(now, firstTraceOf(contact) ?? now);
  } catch (e) {
    log.warn('jours liés', e);
  }
  // Écrit hors du rendu en cours.
  setTimeout(() => writeJson(KEY, { contact, at }), 0);
  return at;
}

// Les jours passés ensemble.
export function daysTogether(since: number, now: number): number {
  const start = new Date(since);
  start.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((today.getTime() - start.getTime()) / DAY));
}
