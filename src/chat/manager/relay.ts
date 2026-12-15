import { AppState } from 'react-native';
import { from_base64, randombytes_buf, to_base64 } from 'react-native-libsodium';

import { open, openBytes, seal, sealBytes } from '../../crypto/box';
import { deleteRelay, downloadRelayChunk, RELAY_CHUNK_BYTES, RELAY_MAX_BYTES, reserveRelay, uploadRelayChunk } from '../../network/relay';
import {
  addMessage,
  addRelayIncoming,
  deleteRelayIncoming,
  deleteUpload,
  finishIncomingFile,
  getMessage,
  getPendingIncomingBytes,
  getRelayIncoming,
  getStalledRelayDownloads,
  getUndelivered,
  getUpload,
  Message,
  saveUpload,
  setFileKey,
} from '../database';
import { isValidFileId, storedFile } from '../files';
import { createStored, openStored, StoredWriter } from '../media';
import { decideOffer } from '../limits';
import { encodeMeta, parseMeta, sanitizeMeta } from '../meta';

import { ChatCore } from './core';
import { hasPreview, notifyMessage } from './notify';
import { sendEvent } from './outbox';
import { fileExtras, replyToOf, textPayload } from './payloads';
import { noteAttempt } from './secure';
import { expiryFor, validTtl } from '../ephemeral';
import { setProgress } from './transfers';
import { FILE_KEY_BYTES, isCount, isFileKind, Payload, PROTOCOL_VERSION } from './types';
import { clearFileProgress } from '../notifications';
import { isRelayEnabled, queuePushAck, textPushPayload } from './wake';
import { t } from '../../i18n';
import { log } from '../../log';

// Relais chiffré des fichiers : seulement si le contact n'est pas joignable en direct depuis quelques
// secondes. Le fichier est chiffré avec sa clé (celle du transfert direct), découpé en morceaux de
// 512 Ko et rangé dans Firebase ; la clé ne voyage que dans le message chiffré du ratchet.

// App ouverte et pas de connexion : on laisse ce temps au direct pour s'ouvrir (le réveil est parti).
const RELAY_DELAY_MS = 2 * 1000;
// Morceaux envoyés ou téléchargés en même temps : chaque aller-retour avec Firebase ne bloque plus le suivant.
const RELAY_PARALLEL = 4;
const RELAY_KINDS = ['image', 'video', 'audio', 'file'];
const RELAY_ID = /^[A-Za-z0-9_-]{22}$/;
// Nébula : au-delà (jamais, le relais s'arrête à 25 Mo), le fichier attendrait un appui sur « Recevoir ».
const AUTO_DOWNLOAD_BYTES = RELAY_MAX_BYTES;

const relayContext = (relayId: string, index: number) => `pear-relay-v1.${relayId}.${index}`;
const chunkCount = (size: number) => Math.ceil(size / RELAY_CHUNK_BYTES);
const isConnected = (core: ChatCore, contact: string) => core.links.get(contact)?.status === 'connected';

export { isRelayEnabled };
// Un texte trop long pour un push part par le relais s'il n'est pas parti en direct après ce délai.
const TEXT_RELAY_DELAY_MS = 3 * 1000;

// Nébula : un fichier passe par le relais dès que le direct risque de ne pas le livrer d'une traite :
// pas de connexion, l'app de l'autre en arrière-plan (réveillée par un push, Android la rendort au
// bout de quelques secondes et le transfert direct était coupé puis repris de zéro), ou la nôtre qui
// se ferme. Un transfert direct déjà en cours continue en direct.
export function prefersRelay(core: ChatCore, contact: string, message: Message) {
  if (!isRelayEnabled() || !RELAY_KINDS.includes(message.kind)) return false;
  if (!message.file_uri || !message.file_size || message.file_size > RELAY_MAX_BYTES) return false;
  if (core.sendingFiles.has(message.id)) return false;
  if (!isConnected(core, contact)) return true;
  return !core.isContactOnline(contact) || AppState.currentState !== 'active';
}

// Appelée à chaque envoi, à chaque perte de connexion et régulièrement : les fichiers que le direct ne
// livrera pas passent par le relais, les textes trop longs pour un push aussi.
export function relayPending(core: ChatCore, contact: string) {
  if (!isRelayEnabled() || !core.online) return;
  const connected = isConnected(core, contact);
  for (const message of getUndelivered(contact)) {
    if (message.kind === 'text') {
      if (connected || !relayTextNeeded(core, contact, message)) continue;
      core.relaying.add(message.id);
      uploadText(core, contact, message)
        .catch((e) => log.warn('texte par le relais', e))
        .finally(() => core.relaying.delete(message.id));
      return;
    }
    if (core.relaying.has(message.id) || message.status === 'refused' || getUpload(message.id, contact)?.state === 'uploaded') continue;
    if (!prefersRelay(core, contact, message)) continue;
    if (!connected && AppState.currentState === 'active' && Date.now() - message.created_at < RELAY_DELAY_MS) continue;
    // La clé du transfert naît d'habitude avec l'offre directe, qui n'est peut-être jamais partie.
    if (!message.file_key) {
      message.file_key = to_base64(randombytes_buf(FILE_KEY_BYTES));
      setFileKey(message.id, contact, message.file_key);
    }
    core.relaying.add(message.id);
    upload(core, contact, message)
      .catch((e) => log.warn('envoi par le relais', e))
      .finally(() => core.relaying.delete(message.id));
    // Un fichier à la fois : le réseau n'est pas partagé entre plusieurs envois.
    return;
  }
}

async function upload(core: ChatCore, contact: string, message: Message) {
  const size = message.file_size ?? 0;
  let state = getUpload(message.id, contact);
  if (!state) {
    const reservation = await reserveRelay(size);
    if (!reservation) return;
    state = { file_id: reservation.id, message_id: message.id, contact, parts_done: 0, state: 'uploading', size };
    saveUpload(state);
  }
  const chunks = chunkCount(size);
  const key = from_base64(message.file_key ?? '');
  const fileId = state.file_id;
  // Le fichier stocké est déchiffré (lot 2.3) puis rechiffré pour le relais avec la clé du transfert.
  // Nébula : lu dans l'ordre, envoyé à RELAY_PARALLEL morceaux à la fois. parts_done reste le nombre
  // de morceaux envoyés d'affilée depuis le début (une reprise repart de là).
  const reader = openStored(message.file_uri ?? '');
  const done = new Set<number>();
  let contiguous = state.parts_done;
  const inFlight = new Set<Promise<void>>();
  try {
    for (let index = state.parts_done; index < chunks; index += 1) {
      // Message supprimé ou relais coupé : le fichier partiel est supprimé. Déjà reçu en direct
      // (transfert direct qui a abouti entre-temps) : pareil, il ne sert plus.
      const current = getMessage(message.id, contact);
      if (!isRelayEnabled() || !current || current.status === 'delivered' || current.status === 'read' || current.status === 'refused') {
        await Promise.allSettled([...inFlight]);
        await deleteRelay(fileId);
        deleteUpload(message.id, contact);
        return;
      }
      const plain = await reader.read(index * RELAY_CHUNK_BYTES, Math.min(RELAY_CHUNK_BYTES, size - index * RELAY_CHUNK_BYTES));
      const sealed = to_base64(sealBytes(plain, key, relayContext(fileId, index)));
      const part = index;
      const sending: Promise<void> = uploadRelayChunk(fileId, part, sealed).then(() => {
        done.add(part);
        while (done.has(contiguous)) {
          done.delete(contiguous);
          contiguous += 1;
        }
        saveUpload({ file_id: fileId, message_id: message.id, contact, parts_done: contiguous, state: 'uploading', size });
        setProgress(core, message.id, contiguous / chunks);
      });
      inFlight.add(sending);
      sending.finally(() => inFlight.delete(sending)).catch(() => undefined);
      if (inFlight.size >= RELAY_PARALLEL) await Promise.race(inFlight);
    }
    await Promise.all(inFlight);
  } finally {
    reader.close();
  }
  saveUpload({ ...state, parts_done: chunks, state: 'uploaded' });
  core.progress.delete(message.id);
  // Le destinataire n'est prévenu qu'une fois tout le fichier en ligne.
  sendEvent(core, contact, {
    action: 'relay',
    id: message.id,
    relay: state.file_id,
    size,
    name: message.text,
    mime: message.file_mime,
    kind: message.kind,
    key: message.file_key,
    camera: message.from_camera === 1,
    forwarded: message.forwarded === 1,
    ...(message.meta ? { meta: parseMeta(message.meta) } : {}),
    ...(message.album ? { album: message.album } : {}),
    ...fileExtras(message),
  });
  // Le dépôt compte comme un essai (heure sous le message) : l'annonce part en direct ou par push.
  noteAttempt(core, contact, message.id);
}

// --- Textes trop longs pour un push ---
// Le texte est chiffré avec une clé à usage unique, déposé en un seul morceau, puis annoncé dans un
// événement chiffré par le ratchet (la clé ne voyage que là). Le destinataire le récupère, l'efface du
// relais et l'acquitte comme un texte reçu en direct ; un doublon est ignoré grâce à l'identifiant.

const textContext = (relayId: string) => `pear-relay-text-v1.${relayId}`;

function relayTextNeeded(core: ChatCore, contact: string, message: Message) {
  if (core.relaying.has(message.id) || Date.now() - message.created_at < TEXT_RELAY_DELAY_MS) return false;
  if (getUpload(message.id, contact)?.state === 'uploaded') return false;
  return textPushPayload(core, contact, message) === null;
}

async function uploadText(core: ChatCore, contact: string, message: Message) {
  const key = randombytes_buf(FILE_KEY_BYTES);
  const plain = JSON.stringify({ v: PROTOCOL_VERSION, ...textPayload(message) });
  // On réserve la taille du texte chiffré : c'est elle qui compte dans le budget du relais.
  const probe = seal(plain, key, textContext('0'.repeat(22)));
  const reservation = await reserveRelay(probe.length);
  if (!reservation) return;
  const sealed = seal(plain, key, textContext(reservation.id));
  await uploadRelayChunk(reservation.id, 0, sealed);
  saveUpload({ file_id: reservation.id, message_id: message.id, contact, parts_done: 1, state: 'uploaded', size: sealed.length });
  sendEvent(core, contact, { action: 'relay-text', id: message.id, relay: reservation.id, key: to_base64(key) });
  noteAttempt(core, contact, message.id);
}

export function isRelayTextOffer(data: Payload): data is Payload & { id: string; relay: string; key: string } {
  return (
    isValidFileId(data.id) &&
    typeof data.relay === 'string' &&
    RELAY_ID.test(data.relay) &&
    typeof data.key === 'string' &&
    from_base64(data.key).length === FILE_KEY_BYTES
  );
}

// Le contenu déchiffré, 'expired' s'il n'est plus là ou illisible, 'retry' si le réseau a manqué.
export async function downloadRelayText(relayId: string, key: string): Promise<unknown> {
  let data: string | null;
  try {
    data = await downloadRelayChunk(relayId, 0);
  } catch (e) {
    log.warn('texte du relais', e);
    return 'retry';
  }
  if (!data) return 'expired';
  try {
    return JSON.parse(open(data, from_base64(key), textContext(relayId)));
  } catch {
    return 'expired';
  }
}

export function deleteRelayText(relayId: string) {
  deleteRelay(relayId).catch((e) => log.warn('suppression du relais', e));
}

// Un fichier annoncé par le relais.
export function receiveRelayOffer(core: ChatCore, contact: string, data: Payload) {
  const { id, relay, size, kind } = data;
  if (!isValidFileId(id) || typeof relay !== 'string' || !RELAY_ID.test(relay) || !isCount(size) || size > RELAY_MAX_BYTES) return;
  if (!isFileKind(kind) || !RELAY_KINDS.includes(kind) || typeof data.name !== 'string') return;
  if (typeof data.key !== 'string' || from_base64(data.key).length !== FILE_KEY_BYTES) return;
  const existing = getMessage(id, contact);
  // Nébula : une réception directe commencée puis coupée (pas en cours) reprend depuis le relais :
  // l'expéditeur n'y reviendra plus en direct.
  if (existing?.mine === 0 && existing.status === 'receiving' && !core.incomingFiles.has(id) && existing.file_key === data.key && !getRelayIncoming(id, contact)) {
    addRelayIncoming({ file_id: relay, contact, message_id: id, size });
    core.track(downloadRelayFile(core, contact, id).catch((e) => log.warn('réception par le relais', e)));
    return;
  }
  // Déjà reçu (en direct ou par un premier avis) : on le confirme encore (accusé perdu) et on libère le relais.
  if (existing) {
    if (existing.mine === 0 && (existing.status === 'delivered' || existing.status === 'read' || existing.status === 'read-pending')) {
      deleteRelay(relay).catch((e) => log.warn('suppression du relais', e));
      const peer = core.links.get(contact)?.peer;
      if (peer?.isOpen()) peer.send({ type: 'ack', id });
      else queuePushAck(core, contact, { id });
    }
    return;
  }

  const decision = decideOffer(kind, size, getPendingIncomingBytes(contact));
  if (decision === 'refuse') return;
  // Nébula : un vocal arrive tout seul lui aussi. Resté « proposé », il s'affichait comme un lecteur
  // sans fichier : impossible à écouter (vocal envoyé pendant qu'on n'était pas sur l'app).
  // Nébula : tout ce qui est accepté d'office (dans les limites de taille de chaque sorte) arrive seul,
  // vidéos et fichiers compris : un média envoyé app fermée n'attend plus un appui sur « Recevoir ».
  const auto = decision === 'accept' && size <= AUTO_DOWNLOAD_BYTES;
  addMessage({
    id,
    contact,
    mine: 0,
    text: data.name.slice(0, 255),
    status: auto ? 'receiving' : 'offered',
    created_at: Date.now(),
    kind,
    from_camera: data.camera === true ? 1 : 0,
    forwarded: data.forwarded === true ? 1 : 0,
    conn_session: core.sessionFor(contact),
    file_uri: storedFile(id).uri,
    file_size: size,
    file_mime: typeof data.mime === 'string' ? data.mime.slice(0, 255) : null,
    file_key: data.key,
    meta: encodeMeta(sanitizeMeta(data.meta)),
    album: isValidFileId(data.album) ? data.album : null,
    reply_to: replyToOf(data),
    expires_at: expiryFor(Date.now(), validTtl(data.ttl)),
    view_once: data.once === true && (kind === 'image' || kind === 'video') ? 1 : 0,
  });
  addRelayIncoming({ file_id: relay, contact, message_id: id, size });
  // Suivi par le réveil en arrière-plan : la tâche du push attend la fin du téléchargement. Sans ça,
  // Android rendormait l'app au milieu et le vocal restait « en réception » jusqu'à la réouverture.
  if (auto) {
    core.track(downloadRelayFile(core, contact, id).catch((e) => log.warn('réception par le relais', e)));
    // Sa mini-preview est déjà là : la notification la montre sans attendre le téléchargement.
    const announced = getMessage(id, contact);
    if (announced && hasPreview(announced) && AppState.currentState !== 'active') notifyMessage(core, contact, announced.created_at);
  }
  // Un fichier proposé ne compte pas comme « non lu » : sans sa date, la notification ne partait pas.
  else if (AppState.currentState !== 'active') notifyMessage(core, contact, getMessage(id, contact)?.created_at);
  core.notify();
}

// Nébula : reprend les téléchargements du relais coupés en route (app fermée pendant la réception).
// Une seule tentative par fichier et par lancement : un fichier expiré du relais ne boucle pas.
const resumed = new Set<string>();
export function resumeRelayDownloads(core: ChatCore) {
  if (!core.online) return;
  for (const { contact, message_id: id } of getStalledRelayDownloads()) {
    if (core.relaying.has(id) || resumed.has(id)) continue;
    resumed.add(id);
    downloadRelayFile(core, contact, id).catch((e) => log.warn('réception par le relais', e));
  }
}

// Télécharge, déchiffre et écrit le fichier, puis le supprime du relais et confirme la réception.
export async function downloadRelayFile(core: ChatCore, contact: string, id: string) {
  const incoming = getRelayIncoming(id, contact);
  const message = getMessage(id, contact);
  if (!incoming || !message?.file_key || core.relaying.has(id)) return;
  core.relaying.add(id);
  core.relayDownloads.set(id, contact);
  const key = from_base64(message.file_key);
  const chunks = chunkCount(incoming.size);
  let writer: StoredWriter | null = null;
  try {
    // Toujours repris de zéro : le fichier est rechiffré sur le disque avec sa propre clé.
    writer = createStored(id, incoming.size, false);
    // Nébula : les morceaux suivants se téléchargent pendant qu'on écrit celui-ci (RELAY_PARALLEL à la
    // fois), et s'écrivent dans l'ordre.
    const fetches = new Map<number, Promise<string | null>>();
    const prefetch = (index: number) => {
      if (index < chunks && !fetches.has(index)) fetches.set(index, downloadRelayChunk(incoming.file_id, index));
    };
    for (let index = 0; index < RELAY_PARALLEL; index += 1) prefetch(index);
    for (let index = 0; index < chunks; index += 1) {
      const data = await fetches.get(index);
      fetches.delete(index);
      prefetch(index + RELAY_PARALLEL);
      if (!data) throw new Error(t('erreur.relaisExpire'));
      await writer.append(openBytes(from_base64(data), key, relayContext(incoming.file_id, index)));
      setProgress(core, id, (index + 1) / chunks);
    }
  } finally {
    writer?.close();
    core.relaying.delete(id);
    core.relayDownloads.delete(id);
    clearFileProgress(id);
  }
  core.progress.delete(id);
  const foreground = AppState.currentState === 'active';
  finishIncomingFile(id, contact, foreground && core.isReading(contact) ? 'read-pending' : 'delivered');
  deleteRelayIncoming(id, contact);
  await deleteRelay(incoming.file_id);
  const peer = core.links.get(contact)?.peer;
  if (peer?.isOpen()) peer.send({ type: 'ack', id });
  else queuePushAck(core, contact, { id });
  const done = getMessage(id, contact);
  if (!foreground && !(done && hasPreview(done))) notifyMessage(core, contact);
  core.notify();
}
