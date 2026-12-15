import { fetchContactToken } from '../../network/tokens';
import { PushResult, sendPush } from '../../network/wake';
import { deleteContactToken, getContactToken, getOutboxEvents, getSetting, getUndelivered, Message, setContactToken } from '../database';
import { encodePushPayload } from '../pushPayload';
import { parseMeta } from '../meta';

import { ChatCore } from './core';
import { offlineRoute } from '../packets';
import { countsAsAttempt } from '../pending';
import { noteAttempt, pushKeysFor, sealedText, sealSecure } from './secure';
import { textPayload } from './payloads';
import { PROTOCOL_VERSION, WAKE_INTERVAL_MS } from './types';
import { sharedEventForPush } from '../../couple/shared';
import { PUSH_BODY_BUDGET } from '../../couple/cycleWindow';
import { log } from '../../log';
import { backgroundSleep } from '../../../modules/pear-native';
import { eventNotifies } from '../pushPriority';

// Pas plus de pushs d'un coup : le serveur limite à 20 par minute et par destinataire.
const MAX_PUSHES_PER_ROUND = 5;
// Les accusés reçus en rafale partent dans un seul push.
const ACK_DELAY_MS = 300;
// Un accusé qui n'a pas pu partir (réseau qui hésite au réveil) est retenté deux fois, avec le même
// contenu chiffré : sans accusé, l'expéditeur croit son message perdu.
const ACK_RETRY_MS = [1500, 4000];
// Nébula : le serveur a refusé un push (plus de 20 par minute vers ce téléphone) : on attend avant de
// réessayer. Avant, chaque tour (toutes les secondes en arrière-plan) retentait pour rien et
// rechiffrait les événements, une clé du ratchet perdue à chaque fois.
const PUSH_PAUSE_MS = 20 * 1000;
// Un tour d'envoi qui dure plus que ça (requête bloquée) n'empêche plus d'en lancer un autre.
const PUSH_RUN_STALE_MS = 40 * 1000;
const NEXT_ROUND_MS = 2000;
const RETRY_ROUND_MS = 3000;


// Réglage « Relais des fichiers » : activé tant qu'il n'a pas été coupé. Il sert aussi aux textes trop
// longs pour un push.
export const isRelayEnabled = () => getSetting('relay_enabled') !== '0';

// Le push d'un texte : son enveloppe gardée (jamais rechiffrée), null s'il ne tient pas dans un push.
export function textPushPayload(core: ChatCore, contact: string, message: Message): string | null {
  const keys = pushKeysFor(core, contact);
  return encodePushPayload(keys.tag, keys.key, sealedText(core, contact, message));
}

// Le contact n'est pas connecté : ce qui attend part chiffré dans un push. Le destinataire l'affiche
// tout de suite, même app fermée. Un texte trop long pour un push passe par le relais (relay.ts) ; un
// fichier déclenche en plus un simple réveil : l'autre téléphone se connecte et le reçoit en direct.
// retried : ce tour suit un push raté ; s'il rate encore, on attend le tour régulier.
export function wakeIfNeeded(core: ChatCore, contact: string, retried = false) {
  // Plus de garde sur « pas de réseau » : Android dit parfois « sans internet » sur un réseau qui marche
  // (Wi-Fi non validé, VPN, DNS privé) et le message attendait pour rien. Sans réseau, l'essai échoue
  // aussitôt et le suivant repart au prochain tour.
  // Connecté : seul ce qui est parti en direct sans accusé depuis DIRECT_ACK_MS repart par push.
  const connected = core.links.get(contact)?.status === 'connected';
  if ((core.pushPausedUntil.get(contact) ?? 0) > Date.now()) return;
  if (connected ? !hasOverdue(core, contact, Date.now()) : getUndelivered(contact).length === 0 && getOutboxEvents(contact).length === 0) return;
  // Nébula : un seul envoi de pushs à la fois par contact ; un appel pendant ce temps relance un tour
  // juste après. Avant, plusieurs tours en parallèle dépassaient la limite du serveur et pouvaient
  // livrer deux textes dans le désordre. Un tour bloqué (réseau) n'empêche pas les suivants longtemps.
  const running = core.pushRuns.get(contact);
  if (running && Date.now() - running.since < PUSH_RUN_STALE_MS) {
    running.again = true;
    return;
  }
  const run = { since: Date.now(), again: false, retry: false };
  core.pushRuns.set(contact, run);
  resolveToken(core, contact)
    .then(async (token) => {
      if (!token) return;
      // Plafond du tour atteint (plusieurs messages d'un coup) : la suite part 2 s plus tard. Push raté
      // (réseau qui hésite) : un nouvel essai 3 s plus tard. Sans attendre le prochain tour de 15 s.
      const outcome = await pushPending(core, contact, token, connected);
      if (outcome === 'done' || (outcome === 'failed' && (retried || !core.online))) return;
      await backgroundSleep(outcome === 'capped' ? NEXT_ROUND_MS : RETRY_ROUND_MS);
      run.again = true;
      run.retry = outcome === 'failed';
    })
    .catch((e) => log.warn('push', e))
    .finally(() => {
      if (core.pushRuns.get(contact) !== run) return;
      core.pushRuns.delete(contact);
      if (run.again) wakeIfNeeded(core, contact, run.retry);
    });
}

// Nébula : un texte ou un événement parti en direct dont l'accusé n'est pas revenu au bout de ce délai
// repart aussi par push (le même paquet pour un texte). Une connexion « connectée » peut être en train
// de mourir : l'autre vient de quitter l'app, de perdre le réseau, ou son téléphone l'a coupée. Avant,
// le message restait dans la connexion morte jusqu'à la suivante (des heures parfois). Le destinataire
// reconnaît un doublon et le réacquitte seulement.
export const DIRECT_ACK_MS = 3000;

function overdueText(core: ChatCore, message: Message, now: number) {
  return message.kind === 'text' && !!message.last_attempt_at && now - message.last_attempt_at >= DIRECT_ACK_MS && !core.pushed.has(message.id);
}

// Compté depuis son départ dans la connexion, pas depuis sa création : un événement ancien qui vient
// de partir en direct à la reconnexion a, lui aussi, le temps d'être confirmé.
function overdueEvent(core: ChatCore, event: { id: string }, now: number) {
  const sentAt = core.directSentAt.get(event.id);
  return sentAt !== undefined && now - sentAt >= DIRECT_ACK_MS && !core.pushed.has(event.id);
}

function hasOverdue(core: ChatCore, contact: string, now: number) {
  return getUndelivered(contact).some((message) => overdueText(core, message, now)) || getOutboxEvents(contact).some((event) => overdueEvent(core, event, now));
}

// Revient vérifier l'accusé d'un envoi direct (attente native : elle tourne aussi écran éteint). Un
// seul contrôle en cours par contact, prolongé jusqu'au dernier envoi : avant, un message parti pendant
// l'attente d'un autre n'était vérifié qu'au tour suivant (15 s plus tard, ou jamais app fermée).
export function checkDirectAck(core: ChatCore, contact: string) {
  const running = core.ackChecks.has(contact);
  core.ackChecks.set(contact, Date.now() + DIRECT_ACK_MS + 200);
  if (running) return;
  const run = async () => {
    for (;;) {
      const due = core.ackChecks.get(contact) ?? 0;
      if (due > Date.now()) await backgroundSleep(due - Date.now());
      wakeIfNeeded(core, contact);
      if ((core.ackChecks.get(contact) ?? 0) <= Date.now()) break;
    }
  };
  run()
    .catch((e) => log.warn('accusé direct', e))
    .finally(() => core.ackChecks.delete(contact));
}

// Attend l'accusé de ce qui vient de partir en direct, au plus DIRECT_ACK_MS (et un peu plus).
async function waitDirectAcks(core: ChatCore, contact: string) {
  const until = Date.now() + DIRECT_ACK_MS + 200;
  const waiting = () => getUndelivered(contact).some((message) => message.kind === 'text' && !!message.last_attempt_at) || getOutboxEvents(contact).length > 0;
  while (Date.now() < until && core.links.get(contact)?.status === 'connected' && waiting()) await backgroundSleep(250);
}

// Un texte parti par push dont l'accusé n'est jamais revenu. Souvent il est bien arrivé et c'est
// l'accusé qui s'est perdu : il voyage en priorité normale, qu'Android jette quand notre app dort (sans
// batterie « sans restriction »). Parfois c'est le push lui-même. Dans les deux cas, le même paquet
// chiffré repart : s'il est déjà arrivé, l'autre téléphone le reconnaît, ne notifie rien et renvoie
// son accusé. Au retour dans l'app après 45 s sans accusé, puis toutes les 2 minutes, au plus 4 essais
// en tout (« Réessayer » reste là ensuite).
const REPUSH_ON_RETURN_MS = 45 * 1000;
const REPUSH_EVERY_MS = 2 * 60 * 1000;
const MAX_AUTO_ATTEMPTS = 4;

export function repushUnconfirmed(core: ChatCore, contact: string, returning = false) {
  if (core.links.get(contact)?.status === 'connected') return;
  const now = Date.now();
  const wait = returning ? REPUSH_ON_RETURN_MS : REPUSH_EVERY_MS;
  let again = false;
  for (const message of getUndelivered(contact)) {
    if (message.kind !== 'text' || !message.last_attempt_at || !core.pushed.has(message.id)) continue;
    if ((message.attempts ?? 0) >= MAX_AUTO_ATTEMPTS || now - message.last_attempt_at < wait) continue;
    core.pushed.delete(message.id);
    again = true;
  }
  if (again) {
    log.info('renvoi sans accusé', contact.slice(0, 6));
    wakeIfNeeded(core, contact);
  }
}

// Le token du contact : celui reçu en direct, sinon celui qu'il a publié (chiffré) dans Firebase. Relu
// au plus une fois par minute, par exemple après un token périmé.
export async function resolveToken(core: ChatCore, contact: string) {
  const known = getContactToken(contact);
  if (known) return known;
  if (!core.identity || Date.now() - (core.tokenFetches.get(contact) ?? 0) < WAKE_INTERVAL_MS) return null;
  core.tokenFetches.set(contact, Date.now());
  const fresh = await fetchContactToken(core.identity, contact);
  if (fresh) setContactToken(contact, fresh);
  return fresh;
}

// Prévient le contact d'un changement (supprimé, bloqué, débloqué) : en direct s'il est connecté,
// sinon par push. Fonctionne aussi pour un contact qu'on vient de retirer de la liste.
export async function sendStatusNow(core: ChatCore, contact: string, state: 'removed' | 'blocked' | 'unblocked') {
  const message = { type: 'status', state };
  const peer = core.links.get(contact)?.peer;
  if (peer?.isOpen()) {
    peer.send({ type: 'ratchet', ...sealSecure(core, contact, message) });
    return;
  }
  const token = await resolveToken(core, contact);
  if (!token) return;
  const keys = pushKeysFor(core, contact);
  const payload = encodePushPayload(keys.tag, keys.key, sealSecure(core, contact, message));
  if (payload) handleResult(core, contact, await sendPush(token, 'msg', payload));
}

// Envoie tout de suite ce qui attend, et attend la fin (réponse depuis une notification, app fermée :
// Android peut arrêter l'app juste après).
// Nébula : connecté, on attend l'accusé direct ; sans lui, le même paquet part par push. Avant, une
// réponse partie dans une connexion en train de mourir restait là, l'app arrêtée juste après.
export async function deliverNow(core: ChatCore, contact: string) {
  if (core.links.get(contact)?.status === 'connected') await waitDirectAcks(core, contact);
  const token = await resolveToken(core, contact);
  if (token) await pushPending(core, contact, token, core.links.get(contact)?.status === 'connected');
}

// overdueOnly : la connexion directe est ouverte ; seul ce qui y est parti sans accusé repart.
// Rend 'capped' si le tour s'est arrêté au plafond MAX_PUSHES_PER_ROUND (la suite part au tour suivant),
// 'failed' si un push n'a pas pu partir (réseau), sinon 'done'.
async function pushPending(core: ChatCore, contact: string, token: string, overdueOnly = false): Promise<'done' | 'capped' | 'failed'> {
  const keys = pushKeysFor(core, contact);
  const now = Date.now();
  let sent = 0;
  let capped = false;
  let failed = false;
  // Ce qui ne tient pas dans un push demande un réveil. Pour les messages listés ici (fichiers…), un
  // réveil accepté compte comme un essai.
  let needsWake = false;
  const waking: string[] = [];
  // payload : le push déjà préparé ; messageId : le message dont c'est un essai (pas pour un événement).
  const send = async (id: string, payload: string, messageId?: string, quiet = false) => {
    if (core.pushed.has(id)) return true;
    if (sent >= MAX_PUSHES_PER_ROUND) {
      capped = true;
      return false;
    }
    core.pushed.add(id);
    sent += 1;
    const result = await sendPush(token, 'msg', payload, { quiet });
    if (messageId && countsAsAttempt(result)) noteAttempt(core, contact, messageId);
    if (result === 'failed') failed = true;
    return handleResult(core, contact, result, id);
  };
  const outcome = () => (capped ? 'capped' : failed ? 'failed' : 'done');

  for (const message of getUndelivered(contact)) {
    if (overdueOnly && !overdueText(core, message, now)) continue;
    if (message.kind !== 'text') {
      waking.push(message.id);
      continue;
    }
    const payload = textPushPayload(core, contact, message);
    const route = offlineRoute(payload, isRelayEnabled());
    if (payload) {
      if (!(await send(message.id, payload, message.id))) return outcome();
    } else if (route === 'wake') {
      // Relais coupé : le même texte allégé (aperçu de lien sans son image) s'il tient dans un push,
      // sinon il attend la connexion directe. Le texte complet reste celui envoyé en direct.
      waking.push(message.id);
      const meta = message.meta ? parseMeta(message.meta) : null;
      if (meta?.preview?.image && !core.pushed.has(message.id) && sent < MAX_PUSHES_PER_ROUND) {
        const lighter = { ...textPayload(message, false), meta: { ...meta, preview: { ...meta.preview, image: undefined } } };
        const light = encodePushPayload(keys.tag, keys.key, sealSecure(core, contact, lighter));
        if (light && !(await send(message.id, light, message.id))) return outcome();
      }
    }
    // route === 'relay' : relayPending (relay.ts) le dépose chiffré dans le relais ; le réveil permet
    // en plus une connexion directe si l'autre téléphone la prend avant.
    else needsWake = true;
  }
  for (const event of getOutboxEvents(contact)) {
    // Vérifié avant de chiffrer : chaque chiffrement d'un événement consomme une clé du ratchet.
    if (core.pushed.has(event.id) || (overdueOnly && !overdueEvent(core, event, now))) continue;
    if (sent >= MAX_PUSHES_PER_ROUND) return 'capped';
    let body = JSON.parse(event.payload);
    // Nébula : déjà chiffré à un essai précédent (push refusé, réseau coupé) : le même paquet repart.
    let payload = core.eventPushes.get(event.id)?.payload ?? null;
    if (!payload) {
      // Nébula : une donnée de couple trop grosse (le cycle) part réduite, mesurée avant de chiffrer.
      const size = (part: Record<string, unknown>) => JSON.stringify({ v: PROTOCOL_VERSION, type: 'event', eventId: event.id, ...part }).length;
      if (size(body) > PUSH_BODY_BUDGET) body = sharedEventForPush(body, size) ?? body;
      // Nébula : l'annonce d'un fichier déposé dans le relais part sans sa mini-preview si elle ne tient
      // pas dans un push : le fichier arrive quand même, l'app fermée.
      if (size(body) > PUSH_BODY_BUDGET && body.action === 'relay' && body.meta?.thumb) body = { ...body, meta: { ...body.meta, thumb: undefined } };
      payload = encodePushPayload(keys.tag, keys.key, sealSecure(core, contact, { type: 'event', eventId: event.id, ...body }));
      if (payload) core.eventPushes.set(event.id, { contact, payload });
    }
    if (!payload) {
      // Trop gros pour un push : il partira en direct, sans être rechiffré à chaque tour.
      core.pushed.add(event.id);
      needsWake = true;
      continue;
    }
    if (!(await send(event.id, payload, undefined, !eventNotifies(body)))) return outcome();
  }
  if (!overdueOnly && (needsWake || waking.length > 0) && Date.now() - (core.lastWake.get(contact) ?? 0) >= WAKE_INTERVAL_MS) {
    core.lastWake.set(contact, Date.now());
    const result = await sendPush(token, 'wake', keys.tag);
    if (countsAsAttempt(result)) waking.forEach((id) => noteAttempt(core, contact, id));
    // Nébula : réveil pas parti : il pourra repartir dès le tour suivant.
    if (result === 'failed' || result === 'limited') core.lastWake.delete(contact);
    if (result === 'failed') failed = true;
    handleResult(core, contact, result);
  }
  return outcome();
}

// Renvoie false s'il faut arrêter d'envoyer pour l'instant.
function handleResult(core: ChatCore, contact: string, result: PushResult, id?: string) {
  if (result === 'sent') return true;
  if (id) core.pushed.delete(id);
  if (result === 'limited') {
    core.pushPausedUntil.set(contact, Date.now() + PUSH_PAUSE_MS);
    log.info('pushs en pause (limite du serveur)', contact.slice(0, 6));
  }
  if (result === 'expired') {
    // Le token ne sert plus : on l'oublie. Le prochain essai relit celui que le contact a publié.
    deleteContactToken(contact);
    log.info('token du contact périmé', contact.slice(0, 6));
  }
  return false;
}

// Un message reçu sans connexion (par push) est confirmé par push aussi : l'expéditeur voit « reçu »
// même si les deux apps restent fermées.
// force : confirmé par push même si une connexion directe est ouverte (elle est peut-être morte : c'est
// pour ça que l'expéditeur est passé par un push).
export function queuePushAck(core: ChatCore, contact: string, ack: { id?: string; eventId?: string }, force = false) {
  let pending = core.pushAcks.get(contact);
  if (!pending) {
    pending = { ids: new Set(), events: new Set(), force: false };
    core.pushAcks.set(contact, pending);
  }
  if (ack.id) pending.ids.add(ack.id);
  if (ack.eventId) pending.events.add(ack.eventId);
  if (force) pending.force = true;
  if (core.pushAckScheduled) return;
  core.pushAckScheduled = true;
  // Attente native, pas setTimeout : écran éteint, les minuteurs de React Native sont arrêtés et
  // l'accusé attendait que le téléphone se rallume (l'expéditeur voyait « Envoi… » pendant ce temps).
  core.pushAckFlush = Promise.all([core.pushAckFlush, backgroundSleep(ACK_DELAY_MS)]).then(() => {
    core.pushAckScheduled = false;
    return flushPushAcks(core);
  });
}

// Attendue par le réveil en arrière-plan avant de rendre la main à Android : jusqu'au dernier envoi
// d'accusés prévu.
export async function settlePushAcks(core: ChatCore) {
  let current: Promise<void>;
  do {
    current = core.pushAckFlush;
    await current.catch(() => undefined);
  } while (current !== core.pushAckFlush);
}

async function flushPushAcks(core: ChatCore) {
  const all = [...core.pushAcks];
  core.pushAcks.clear();
  for (const [contact, { ids, events, force }] of all) {
    // Connecté entre-temps : les accusés partent par la connexion. Avant, ils étaient oubliés (on les
    // croyait déjà partis en direct, mais ils avaient été mis de côté faute de connexion) : l'expéditeur
    // restait sur « Envoi… » et renvoyait son message toutes les 2 minutes.
    const peer = core.links.get(contact)?.peer;
    if (peer?.isOpen()) {
      const direct = [...ids].every((id) => peer.send({ type: 'ack', id })) && [...events].every((id) => peer.send({ type: 'event-ack', id }));
      if (direct && !force) continue;
    }
    const token = await resolveToken(core, contact);
    if (!token) continue;
    const keys = pushKeysFor(core, contact);
    const payload = encodePushPayload(keys.tag, keys.key, sealSecure(core, contact, { type: 'acks', ids: [...ids], events: [...events] }));
    if (!payload) continue;
    // Un accusé n'affiche rien : priorité normale. Chiffré une seule fois, renvoyé tel quel.
    let result = await sendPush(token, 'msg', payload, { quiet: true });
    for (const delay of ACK_RETRY_MS) {
      if (result !== 'failed' && result !== 'limited') break;
      await backgroundSleep(delay);
      if (core.links.get(contact)?.status === 'connected') break;
      result = await sendPush(token, 'msg', payload, { quiet: true });
    }
    handleResult(core, contact, result);
  }
}

// Le token voyage dans la connexion chiffrée : ni le QR code ni Firebase ne le transportent.
export function shareToken(core: ChatCore, contact?: string) {
  if (!core.myToken) return;
  const message = { type: 'token', token: core.myToken };
  if (contact) core.links.get(contact)?.peer.send(message);
  else core.links.forEach((link) => link.peer.send(message));
}
