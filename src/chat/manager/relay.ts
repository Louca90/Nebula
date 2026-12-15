import { AppState } from 'react-native';
import { from_base64, randombytes_buf, to_base64 } from 'react-native-libsodium';
import { Paths } from 'expo-file-system';

import { open, openBytes, seal, sealBytes } from '../../crypto/box';
import { deleteRelay, downloadRelayChunk, reserveRelay, uploadRelayChunk } from '../../network/relay';
import { announcedParts, chunkAt, chunkCount, partCount, partSize, RELAY_CHUNK_BYTES, RELAY_FILE_MAX_BYTES, RELAY_ID, relayParts, resumeAlign } from '../relayLayout';
import {
  addMessage,
  addRelayIncoming,
  deleteRelayIncoming,
  deleteUpload,
  finishIncomingFile,
  getMessage,
  getOutboxEvents,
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
import { createStored, openStored, STORE_CHUNK_BYTES, StoredWriter } from '../media';
import { sealedLength } from '../sealedFormat';
import { decideOffer } from '../limits';
import { encodeMeta, parseMeta, sanitizeMeta } from '../meta';

import { ChatCore } from './core';
import { hasPreview, notifyMessage } from './notify';
import { flush, sendEvent } from './outbox';
import { fileExtras, replyToOf, textPayload } from './payloads';
import { noteAttempt } from './secure';
import { expiryFor, validTtl } from '../ephemeral';
import { dropIncomingFile, holdSendService, releaseSendService, requestDirect, setProgress } from './transfers';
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
// Nébula : au-delà (jamais, le relais s'arrête à RELAY_FILE_MAX_BYTES), le fichier attendrait un appui
// sur « Recevoir ». En dessous, les limites de chaque sorte décident (vidéo : 100 Mo, voir decideOffer).
const AUTO_DOWNLOAD_BYTES = RELAY_FILE_MAX_BYTES;
// Nébula : relais refusé par le serveur (20 fichiers par jour, budget du mois) : les fichiers passent
// en direct pendant ce temps, au lieu d'attendre un relais qui ne viendra pas. Serveur injoignable :
// nouvel essai bien plus tôt.
const RELAY_REFUSED_PAUSE_MS = 10 * 60 * 1000;
const RELAY_RETRY_MS = 20 * 1000;
// Un dépôt commencé et jamais fini est effacé du serveur au bout de 24 h : passé ce délai, on ne le
// reprend pas, on recommence avec une nouvelle réservation.
const UPLOAD_STALE_MS = 20 * 60 * 60 * 1000;
// Téléchargement raté : nouvel essai de plus en plus espacé (30 s, 1 min, 2 min… jusqu'à 30 min).
const DOWNLOAD_RETRY_MS = 30 * 1000;
const DOWNLOAD_RETRY_MAX_MS = 30 * 60 * 1000;
// Morceau illisible (clé qui ne correspond pas) : après ces essais, le fichier attend le direct.
const MAX_UNREADABLE = 3;
// Dépôt qui échoue à chaque essai : après ces essais, il est abandonné et le fichier part en direct
// pendant RELAY_REFUSED_PAUSE_MS.
const MAX_UPLOAD_FAILURES = 3;
const uploadFailures = new Map<string, number>();

// Nébula : morceau `local` de la part `relay` (voir relayLayout.ts). Un fichier d'une seule part garde
// exactement les contextes d'avant.
const relayContext = (relayId: string, index: number) => `pear-relay-v1.${relayId}.${index}`;
// Nébula : une reprise de téléchargement repart sur une frontière commune aux morceaux du relais
// (512 Ko) et à ceux du disque : avant, chaque coupure faisait tout retélécharger.
const RESUME_ALIGN = resumeAlign(STORE_CHUNK_BYTES);
const isConnected = (core: ChatCore, contact: string) => core.links.get(contact)?.status === 'connected';

export { isRelayEnabled };
// Un texte trop long pour un push part par le relais s'il n'est pas parti en direct après ce délai.
const TEXT_RELAY_DELAY_MS = 3 * 1000;

// Nébula : un fichier passe par le relais dès que le direct risque de ne pas le livrer d'une traite :
// pas de connexion, l'app de l'autre en arrière-plan (réveillée par un push, Android la rendort au
// bout de quelques secondes et le transfert direct était coupé puis repris de zéro), ou la nôtre qui
// se ferme. Un transfert direct déjà en cours continue en direct.
export function prefersRelay(core: ChatCore, contact: string, message: Message) {
  if (!isRelayEnabled() || !RELAY_KINDS.includes(message.kind) || core.relayPausedUntil > Date.now()) return false;
  // Nébula : son dépôt vient d'échouer : en attendant le prochain essai, le direct peut le livrer.
  if ((core.relayRetryAt.get(message.id) ?? 0) > Date.now()) return false;
  if (!message.file_uri || !message.file_size || message.file_size > RELAY_FILE_MAX_BYTES) return false;
  if (core.sendingFiles.has(message.id)) return false;
  if (!isConnected(core, contact)) return true;
  return !core.isContactOnline(contact) || AppState.currentState !== 'active';
}

// Nébula : ce fichier ne doit pas partir en direct maintenant : il est en dépôt dans le relais (ou un
// dépôt commencé va reprendre), son annonce n'a pas encore été confirmée, ou le relais le livrera
// mieux (prefersRelay). Une fois l'annonce confirmée, l'offre directe repart : le destinataire
// l'ignore s'il télécharge depuis le relais, et la prend si le relais n'a plus le fichier (expiré).
export function relayHolds(core: ChatCore, contact: string, message: Message) {
  if (!isRelayEnabled()) return false;
  if (core.relaying.has(message.id)) return true;
  const upload = getUpload(message.id, contact);
  // Un dépôt commencé reprendra, sauf s'il est trop vieux ou vient d'échouer.
  if (upload?.state === 'uploading') return Date.now() - (upload.saved_at ?? 0) < UPLOAD_STALE_MS && (core.relayRetryAt.get(message.id) ?? 0) <= Date.now();
  if (upload?.state === 'uploaded') return relayAnnounced(contact, message.id);
  return prefersRelay(core, contact, message);
}

// L'annonce « relay » de ce fichier attend encore son accusé.
function relayAnnounced(contact: string, id: string) {
  return getOutboxEvents(contact).some((event) => {
    try {
      const body = JSON.parse(event.payload) as { action?: unknown; id?: unknown };
      return body.action === 'relay' && body.id === id;
    } catch {
      return false;
    }
  });
}

// Appelée à chaque envoi, à chaque perte de connexion et régulièrement : les fichiers que le direct ne
// livrera pas passent par le relais, les textes trop longs pour un push aussi.
export function relayPending(core: ChatCore, contact: string) {
  if (!isRelayEnabled() || !core.online) return;
  const connected = isConnected(core, contact);
  const now = Date.now();
  for (const message of getUndelivered(contact)) {
    if (message.kind === 'text') {
      if (connected || core.relayPausedUntil > now || !relayTextNeeded(core, contact, message)) continue;
      core.relaying.add(message.id);
      uploadText(core, contact, message)
        .catch((e) => log.warn('texte par le relais', e))
        .finally(() => core.relaying.delete(message.id));
      return;
    }
    if (core.relaying.has(message.id) || message.status === 'refused' || (core.relayRetryAt.get(message.id) ?? 0) > now) continue;
    let upload = getUpload(message.id, contact);
    if (upload?.state === 'uploaded') continue;
    // Nébula : un dépôt resté en route plus d'un jour n'existe plus sur le serveur : on repart de zéro.
    if (upload && now - (upload.saved_at ?? 0) >= UPLOAD_STALE_MS) {
      deleteRelay(upload.file_id).catch((e) => log.warn('suppression du relais', e));
      deleteUpload(message.id, contact);
      upload = null;
    }
    // Nébula : un dépôt commencé (app fermée en route) reprend où il en était, sans nouvelle réservation,
    // même si les deux apps sont maintenant ouvertes : avant, il ne partait plus ni en direct ni par le relais.
    if (upload) {
      if (core.sendingFiles.has(message.id) || !message.file_uri) continue;
    } else {
      if (!prefersRelay(core, contact, message)) continue;
      if (!connected && AppState.currentState === 'active' && now - message.created_at < RELAY_DELAY_MS) continue;
    }
    // La clé du transfert naît d'habitude avec l'offre directe, qui n'est peut-être jamais partie.
    if (!message.file_key) {
      message.file_key = to_base64(randombytes_buf(FILE_KEY_BYTES));
      setFileKey(message.id, contact, message.file_key);
    }
    core.relaying.add(message.id);
    holdSendService(core, contact, message.file_size ?? 0);
    uploadFile(core, contact, message)
      .then(() => uploadFailures.delete(message.id))
      .catch((e) => {
        log.warn('envoi par le relais', e);
        const failures = (uploadFailures.get(message.id) ?? 0) + 1;
        uploadFailures.set(message.id, failures);
        core.relayRetryAt.set(message.id, Date.now() + (failures >= MAX_UPLOAD_FAILURES ? RELAY_REFUSED_PAUSE_MS : RELAY_RETRY_MS));
        // Nébula : trop d'échecs : ce dépôt est abandonné (un prochain repartira de zéro), et l'offre
        // directe part si une connexion est ouverte.
        if (failures >= MAX_UPLOAD_FAILURES) {
          uploadFailures.delete(message.id);
          const stuck = getUpload(message.id, contact);
          if (stuck?.state === 'uploading') {
            deleteRelay(stuck.file_id).catch((err) => log.warn('suppression du relais', err));
            deleteUpload(message.id, contact);
          }
        }
        flush(core, contact);
      })
      .finally(() => {
        core.relaying.delete(message.id);
        // Nébula : le fichier suivant (album, vocaux à la suite) part aussitôt, sans attendre le tour
        // suivant (jusqu'à 15 s app ouverte).
        relayPending(core, contact);
        releaseSendService(core);
      });
    // Un fichier à la fois : le réseau n'est pas partagé entre plusieurs envois.
    return;
  }
}

// Nébula : réservation refusée ou impossible : pause du relais, et l'offre directe part (flush) si
// une connexion est ouverte.
function pauseRelay(core: ChatCore, contact: string, refused: boolean) {
  core.relayPausedUntil = Date.now() + (refused ? RELAY_REFUSED_PAUSE_MS : RELAY_RETRY_MS);
  log.info(refused ? 'relais refusé par le serveur, fichiers en direct' : 'relais injoignable, nouvel essai bientôt');
  flush(core, contact);
}

// Nébula : réserve toutes les parts du fichier avant d'envoyer quoi que ce soit : un refus (20 dépôts du
// jour, budget du mois) arrive avant d'avoir envoyé des centaines de Mo pour rien. Réseau coupé entre
// deux réservations : celles déjà obtenues servent au prochain essai. Refus : celles-là, vides, sont
// effacées par le serveur au bout de 24 h (et rendues au budget).
const reservedParts = new Map<string, string[]>();

async function reserveParts(core: ChatCore, contact: string, messageId: string, size: number): Promise<string[] | null> {
  const count = partCount(size);
  const parts = reservedParts.get(messageId) ?? [];
  while (parts.length < count) {
    const bytes = partSize(size, parts.length);
    const reservation = await reserveRelay(bytes);
    // Un serveur qui découperait autrement que nous : le fichier passe en direct.
    const unexpected = !!reservation && reservation !== 'refused' && reservation.chunks !== chunkCount(bytes);
    if (!reservation || reservation === 'refused' || unexpected) {
      if (reservation === null) reservedParts.set(messageId, parts);
      else reservedParts.delete(messageId);
      if (unexpected) log.warn('relais : découpage inattendu du serveur');
      pauseRelay(core, contact, reservation !== null);
      return null;
    }
    parts.push(reservation.id);
  }
  reservedParts.delete(messageId);
  return parts;
}

async function uploadFile(core: ChatCore, contact: string, message: Message) {
  const size = message.file_size ?? 0;
  let state = getUpload(message.id, contact);
  if (!state) {
    const reserved = await reserveParts(core, contact, message.id, size);
    if (!reserved) return;
    state = { file_id: reserved.join(' '), message_id: message.id, contact, parts_done: 0, state: 'uploading', size };
    saveUpload(state);
  }
  const chunks = chunkCount(size);
  const key = from_base64(message.file_key ?? '');
  const fileId = state.file_id;
  const parts = relayParts(fileId);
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
        // Sans attendre : hors réseau, la suppression attend son retour et l'app resterait éveillée.
        deleteRelay(fileId).catch((e) => log.warn('suppression du relais', e));
        deleteUpload(message.id, contact);
        return;
      }
      const plain = await reader.read(index * RELAY_CHUNK_BYTES, Math.min(RELAY_CHUNK_BYTES, size - index * RELAY_CHUNK_BYTES));
      const { relay, local } = chunkAt(parts, index);
      const sealed = to_base64(sealBytes(plain, key, relayContext(relay, local)));
      const part = index;
      const sending: Promise<void> = uploadRelayChunk(relay, local, sealed).then(() => {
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
  // Nébula : reçu en direct (ou supprimé) pendant les derniers morceaux : pas d'annonce inutile.
  const after = getMessage(message.id, contact);
  if (!after || after.status === 'delivered' || after.status === 'read' || after.status === 'refused') {
    deleteRelay(fileId).catch((e) => log.warn('suppression du relais', e));
    deleteUpload(message.id, contact);
    return;
  }
  saveUpload({ ...state, parts_done: chunks, state: 'uploaded' });
  core.progress.delete(message.id);
  // Le destinataire n'est prévenu qu'une fois tout le fichier en ligne.
  sendEvent(core, contact, {
    action: 'relay',
    id: message.id,
    relay: parts[0],
    // Nébula : plusieurs parts. Une version d'avant ignore l'annonce (plus de 25 Mo) : après son accusé,
    // le fichier lui est proposé en direct (relayHolds).
    ...(parts.length > 1 ? { parts } : {}),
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

// Nébula : un téléchargement raté est repris plus tard, de plus en plus espacé. Un fichier que le relais
// n'a plus (expiré, supprimé) ou qu'on ne sait pas ouvrir n'y est plus attendu : l'expéditeur, dont
// l'annonce a été confirmée, le propose de nouveau en direct à la prochaine connexion.
function relayDownloadFailed(core: ChatCore, contact: string, id: string, failure: 'expired' | 'unreadable' | 'network') {
  core.progress.delete(id);
  const failures = (downloadFailures.get(id) ?? 0) + 1;
  downloadFailures.set(id, failures);
  core.relayRetryAt.set(id, Date.now() + Math.min(DOWNLOAD_RETRY_MAX_MS, DOWNLOAD_RETRY_MS * 2 ** (failures - 1)));
  const unreadableCount = failure === 'unreadable' ? (unreadable.get(id) ?? 0) + 1 : 0;
  if (failure === 'unreadable') unreadable.set(id, unreadableCount);
  if (failure === 'expired' || unreadableCount >= MAX_UNREADABLE) {
    log.warn('fichier plus disponible dans le relais, attente du direct', failure);
    deleteRelayIncoming(id, contact);
    downloadFailures.delete(id);
    unreadable.delete(id);
    core.relayRetryAt.delete(id);
    // Connecté : on le demande en direct tout de suite.
    requestDirect(core, contact, id);
  }
  core.notify();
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
  if (!reservation || reservation === 'refused') {
    core.relayPausedUntil = Date.now() + (reservation === 'refused' ? RELAY_REFUSED_PAUSE_MS : RELAY_RETRY_MS);
    return;
  }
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
  const { id, size, kind } = data;
  // Nébula : une part (25 Mo au plus) ou plusieurs (voir relayLayout.ts).
  const parts = announcedParts(data.relay, data.parts, size);
  if (!isValidFileId(id) || !parts || !isCount(size)) return;
  const relay = parts.join(' ');
  if (!isFileKind(kind) || !RELAY_KINDS.includes(kind) || typeof data.name !== 'string') return;
  if (typeof data.key !== 'string' || from_base64(data.key).length !== FILE_KEY_BYTES) return;
  const existing = getMessage(id, contact);
  // Nébula : déjà annoncé en direct, pas encore reçu : il arrive maintenant par le relais. L'expéditeur
  // ne dépose dans le relais qu'un fichier qu'il n'envoie pas en direct : une réception directe de ce
  // fichier (coupée, ou figée dans une connexion morte) s'arrête et le relais prend la suite. Avant,
  // l'annonce était ignorée tant que la réception directe restait ouverte, et le fichier restait « en
  // réception » pour toujours. Proposé (« Recevoir »), il se téléchargera du relais à l'acceptation.
  if (existing?.mine === 0 && (existing.status === 'receiving' || existing.status === 'offered')) {
    const known = getRelayIncoming(id, contact);
    // Une annonce déjà connue (renvoyée, accusé perdu) ne coupe pas une réception directe en cours.
    const fresh = known?.file_id !== relay;
    if (fresh) {
      if (known) deleteRelayIncoming(id, contact);
      if (existing.file_key !== data.key) setFileKey(id, contact, data.key);
      addRelayIncoming({ file_id: relay, contact, message_id: id, size });
      downloadFailures.delete(id);
      core.relayRetryAt.delete(id);
    }
    if (existing.status === 'receiving') {
      if (fresh) dropIncomingFile(core, contact, id);
      if (fresh || (core.relayRetryAt.get(id) ?? 0) <= Date.now()) {
        core.track(downloadRelayFile(core, contact, id).catch((e) => log.warn('réception par le relais', e)));
      }
    }
    core.notify();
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

// Nébula : reprend les téléchargements du relais coupés en route (app fermée pendant la réception, réseau
// perdu). Les essais ratés s'espacent (downloadFailures) ; un fichier expiré du relais n'y est plus
// listé (voir downloadRelayFile) et attend l'offre directe de l'expéditeur.
const downloadFailures = new Map<string, number>();
const unreadable = new Map<string, number>();

export function resumeRelayDownloads(core: ChatCore) {
  if (!core.online) return;
  const now = Date.now();
  for (const { contact, message_id: id } of getStalledRelayDownloads()) {
    if (core.relaying.has(id) || core.incomingFiles.has(id) || (core.relayRetryAt.get(id) ?? 0) > now) continue;
    downloadRelayFile(core, contact, id).catch((e) => log.warn('réception par le relais', e));
  }
}

// Télécharge, déchiffre et écrit le fichier, puis le supprime du relais et confirme la réception.
export async function downloadRelayFile(core: ChatCore, contact: string, id: string) {
  const incoming = getRelayIncoming(id, contact);
  const message = getMessage(id, contact);
  // Nébula : une réception directe du même fichier est en cours : elle finit (ou s'arrête) d'abord.
  if (!incoming || !message?.file_key || core.relaying.has(id) || core.incomingFiles.has(id)) return;
  core.relaying.add(id);
  core.relayDownloads.set(id, contact);
  const key = from_base64(message.file_key);
  const chunks = chunkCount(incoming.size);
  const parts = relayParts(incoming.file_id);
  let writer: StoredWriter | null = null;
  let complete = false;
  // 'expired' : le relais n'a plus le fichier ; 'unreadable' : un morceau ne s'ouvre pas avec la clé.
  let failure: 'expired' | 'unreadable' | 'network' = 'network';
  try {
    // Nébula : une réception directe du même fichier, arrêtée juste avant, finit d'écrire d'abord :
    // sinon ses dernières écritures se mélangeaient au fichier recommencé.
    await core.writeQueue.catch(() => undefined);
    // Nébula : une annonce dont les parts ne correspondent pas à la taille : le fichier attend le direct.
    if (parts.length !== partCount(incoming.size)) {
      failure = 'expired';
      throw new Error(t('erreur.relaisExpire'));
    }
    // Nébula : repris là où il en était (frontière RESUME_ALIGN), le fichier rechiffré sur le disque
    // avec sa propre clé. Avant, toujours repris de zéro : une grosse vidéo coupée à 90 % repartait à 0.
    writer = createStored(id, incoming.size, true, RESUME_ALIGN);
    const start = writer.written >= incoming.size ? chunks : writer.written / RELAY_CHUNK_BYTES;
    // Pas la place de finir : nouvel essai plus tard (espacé), plutôt qu'un fichier tronqué.
    if (sealedLength(incoming.size, STORE_CHUNK_BYTES) - sealedLength(writer.written, STORE_CHUNK_BYTES) > Paths.availableDiskSpace) {
      throw new Error('pas assez de place pour recevoir un fichier');
    }
    // Nébula : les morceaux suivants se téléchargent pendant qu'on écrit celui-ci (RELAY_PARALLEL à la
    // fois), et s'écrivent dans l'ordre.
    const fetches = new Map<number, Promise<string | null>>();
    const prefetch = (index: number) => {
      if (index >= chunks || fetches.has(index)) return;
      const { relay, local } = chunkAt(parts, index);
      const fetching = downloadRelayChunk(relay, local);
      // Un morceau d'avance dont l'échec arrive après l'arrêt de la boucle ne doit rien lever.
      fetching.catch(() => undefined);
      fetches.set(index, fetching);
    };
    for (let index = start; index < start + RELAY_PARALLEL; index += 1) prefetch(index);
    for (let index = start; index < chunks; index += 1) {
      const data = await fetches.get(index);
      fetches.delete(index);
      prefetch(index + RELAY_PARALLEL);
      if (!data) {
        failure = 'expired';
        throw new Error(t('erreur.relaisExpire'));
      }
      let plain: Uint8Array;
      try {
        const { relay, local } = chunkAt(parts, index);
        plain = openBytes(from_base64(data), key, relayContext(relay, local));
      } catch (e) {
        failure = 'unreadable';
        throw e;
      }
      await writer.append(plain);
      setProgress(core, id, (index + 1) / chunks);
    }
    complete = true;
  } finally {
    writer?.close();
    core.relaying.delete(id);
    core.relayDownloads.delete(id);
    clearFileProgress(id);
    if (!complete) relayDownloadFailed(core, contact, id, failure);
  }
  downloadFailures.delete(id);
  unreadable.delete(id);
  core.relayRetryAt.delete(id);
  core.progress.delete(id);
  const foreground = AppState.currentState === 'active';
  finishIncomingFile(id, contact, foreground && core.isReading(contact) ? 'read-pending' : 'delivered');
  deleteRelayIncoming(id, contact);
  // Nébula : l'accusé et la notification n'attendent pas la suppression du relais, qui attend le
  // réseau s'il vient de tomber.
  const peer = core.links.get(contact)?.peer;
  if (!(peer?.isOpen() && peer.send({ type: 'ack', id }))) queuePushAck(core, contact, { id });
  deleteRelay(incoming.file_id).catch((e) => log.warn('suppression du relais', e));
  const done = getMessage(id, contact);
  if (!foreground && !(done && hasPreview(done))) notifyMessage(core, contact);
  core.notify();
}
