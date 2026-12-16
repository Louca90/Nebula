import { AppState } from 'react-native';
import { File, FileMode, Paths } from 'expo-file-system';
import { from_base64, randombytes_buf, to_base64 } from 'react-native-libsodium';

import { openBytes, sealBytes } from '../../crypto/box';
import { deleteRelay } from '../../network/relay';
import { TRANSFER_SERVICE_MIN_BYTES } from '../../config';
import {
  addMessage,
  deleteFileAndKey,
  deleteOldAvatars,
  finishIncomingFile,
  getMessage,
  deleteRelayIncoming,
  getPendingIncomingBytes,
  getRelayIncoming,
  setContactProfileField,
  setConversationSetting,
  setFileSize,
  setIncomingStatus,
} from '../database';
import { CHUNK_BYTES, isValidFileId, MAX_FILE_BYTES, storedFile, storedFileId } from '../files';
import { makeBlurThumb } from '../thumb';
import { isSelf } from '../self';
import { expiryFor, validTtl } from '../ephemeral';
import { ephemeralFor } from './outbox';
import { createStored, openStored, StoredReader, STORE_CHUNK_BYTES, storedSize, storeOutgoingFile } from '../media';
import { sealedLength } from '../sealedFormat';
import { encodeMeta, sanitizeMeta } from '../meta';

import { decideOffer } from '../limits';
import { clearFileProgress, showFilePaused, showFileProgress, showSendProgress, startSendingService, stopSendingService } from '../notifications';

import { ChatCore } from './core';
import { replyToOf } from './payloads';
import { hasPreview, notifyMessage } from './notify';
import { flush } from './outbox';
import {
  CHUNK_INDEX_BYTES,
  DISK_BATCH_BYTES,
  FILE_ID_BYTES,
  FILE_KEY_BYTES,
  fileContext,
  IncomingFile,
  isCount,
  isFileKind,
  Payload,
  PickedFile,
  PROGRESS_NOTIFY_MS,
  SEND_WINDOW_BYTES,
  SEND_WINDOW_CHUNKS,
  WINDOW_POLL_MS,
  WIRE_CHUNK_BYTES,
} from './types';
import { wakeIfNeeded } from './wake';
import { relayPending } from './relay';
import { log } from '../../log';
import { backgroundSleep } from '../../../modules/pear-native';
import { getDisplayName } from '../displayName';
import { compressForSend } from '../videoCompress';

// Nébula : sans un seul accusé de morceau pendant ce temps, l'envoi direct s'arrête.
const STALLED_SEND_MS = 30 * 1000;
// Nébula : une réception directe sans aucun morceau pendant ce temps, connexion ouverte, redemande la
// suite. Avant, un envoi arrêté (ou perdu) dans une connexion restée ouverte n'était jamais relancé : le
// fichier restait « en envoi » d'un côté et « en réception » de l'autre jusqu'à une reconnexion.
const STALLED_RECEIVE_MS = 10 * 1000;

export async function sendFile(core: ChatCore, contact: string, file: PickedFile) {
  const id = to_base64(randombytes_buf(FILE_ID_BYTES));
  // Miniature floue (lot 4.4) : faite avant le rangement, tant que le fichier est encore lisible tel
  // quel. Un fichier transféré garde celle du message d'origine ; un sticker n'en a pas.
  // Un média à vue unique n'a pas de miniature : rien ne doit en rester.
  const once = file.once === true && !isSelf(contact) && (file.kind === 'image' || file.kind === 'video');
  if (once) file = { ...file, meta: undefined, album: undefined };
  else if (!file.meta?.thumb && !file.meta?.sticker && !storedFileId(file.uri)) {
    const thumb = await makeBlurThumb(file.uri, file.kind);
    if (thumb) file = { ...file, meta: { ...file.meta, thumb } };
  }
  // Nébula : une vidéo (pas un fichier déjà rangé : transfert d'un message) est recompressée avant
  // d'être rangée ; la conversation montre « Compression de la vidéo… » pendant ce temps.
  let source = file.uri;
  if (file.kind === 'video' && !storedFileId(file.uri)) {
    core.preparing.set(contact, 0);
    holdSendService(core, contact, TRANSFER_SERVICE_MIN_BYTES);
    core.notify();
    try {
      const compressed = await compressForSend(file.uri, file.keepSource === true, (progress) => {
        core.preparing.set(contact, progress);
        core.fileProgressAt = Date.now();
        showSendProgress(progress, 'compress');
        core.notify();
      });
      if (compressed) source = compressed.uri;
    } finally {
      core.preparing.delete(contact);
      core.notify();
    }
  }
  const uri = await storeOutgoingFile(source, id, file.keepSource);
  // L'originale de passage (caméra) ne sert plus : seule la version compressée a été rangée.
  if (source !== file.uri && !file.keepSource && file.uri.startsWith(Paths.cache.uri)) {
    try {
      new File(file.uri).delete();
    } catch (e) {
      log.warn('suppression du fichier de passage', e);
    }
  }
  // Seule la taille du fichier stocké compte : le sélecteur donne parfois celle de l'original avant
  // compression (photo réduite par quality).
  const size = storedSize(uri) || file.size;
  if (size === 0) {
    deleteFileAndKey(uri);
    throw new Error('Ce fichier semble vide.');
  }
  const now = Date.now();
  // Fond et photo de profil ne sont pas des messages : ils ne s'effacent pas avec le minuteur.
  const ttl = file.kind === 'wallpaper' || file.kind === 'avatar' ? null : ephemeralFor(contact);
  addMessage({
    id,
    contact,
    mine: 1,
    text: file.name,
    // Notes à moi-même : le fichier est rangé, il ne part nulle part.
    status: isSelf(contact) ? 'read' : 'sending',
    created_at: now,
    expires_at: expiryFor(now, ttl),
    view_once: once ? 1 : 0,
    kind: file.kind,
    file_uri: uri,
    file_size: size,
    file_mime: file.mime,
    from_camera: file.fromCamera ? 1 : 0,
    forwarded: file.forwarded ? 1 : 0,
    conn_session: core.sessionFor(contact),
    meta: encodeMeta(file.meta),
    album: file.album ?? null,
    reply_to: file.replyTo ?? null,
  });
  flush(core, contact);
  wakeIfNeeded(core, contact);
  // Nébula : sans connexion directe (ou l'autre app en arrière-plan), le dépôt dans le relais commence
  // tout de suite, puis de nouveau quand le délai laissé au direct est passé.
  relayPending(core, contact);
  backgroundSleep(2500)
    .then(() => relayPending(core, contact))
    .catch((e) => log.warn('envoi par le relais', e));
  core.notify();
  return uri;
}

export function dropIncomingFile(core: ChatCore, contact: string, id: string) {
  const incoming = core.incomingFiles.get(id);
  if (incoming?.contact !== contact) return;
  core.incomingFiles.delete(id);
  core.progress.delete(id);
  clearFileProgress(id);
  core.writeQueue = core.writeQueue.then(() => incoming.writer.close()).catch((e) => log.warn('écriture du fichier', e));
}

// Nébula : un gros envoi (ou la compression d'une vidéo) lance le service de premier plan dès son début,
// app ouverte. Avant, il ne partait qu'en quittant l'app, et Android le refusait souvent : l'envoi
// s'arrêtait net. Il s'arrête quand plus aucun envoi de fichier ne tourne (releaseSendService).
export function holdSendService(core: ChatCore, contact: string, size: number) {
  if (core.sendServiceHeld || size < TRANSFER_SERVICE_MIN_BYTES) return;
  core.sendServiceHeld = true;
  startSendingService(getDisplayName(contact, core.names.get(contact) ?? 'Nébula'))
    .then((started) => {
      if (!started) core.sendServiceHeld = false;
    })
    .catch((e) => log.warn('service d\'envoi', e));
}

export function releaseSendService(core: ChatCore) {
  if (!core.sendServiceHeld || core.sendingFiles.size > 0 || core.relaying.size > 0 || core.preparing.size > 0) return;
  core.sendServiceHeld = false;
  stopSendingService().catch((e) => log.warn('service d\'envoi', e));
}

export function setProgress(core: ChatCore, id: string, value: number) {
  core.progress.set(id, value);
  // Un envoi : son vrai pourcentage dans la notification « Envoi à … » (plus une barre qui tourne).
  if (core.sendingFiles.has(id) || core.relaying.has(id)) showSendProgress(value);
  core.lastActivity = Date.now();
  core.fileProgressAt = Date.now();
  if (Date.now() - core.lastProgressNotify > PROGRESS_NOTIFY_MS) {
    core.lastProgressNotify = Date.now();
    core.notify();
    // App en arrière-plan : un fichier reçu montre sa progression dans une notification.
    // Seulement les fichiers qu'on a vraiment demandé à voir : pas la photo de profil ni le fond d'écran,
    // qui arrivent tout seuls.
    // Nébula : un téléchargement depuis le relais aussi (sa notification tient l'app éveillée).
    // Nébula : une grosse réception la montre dès le début, app ouverte : son service de premier plan est
    // alors déjà lancé quand on quitte l'app (Android refuse souvent de le lancer après).
    const from = core.incomingFiles.get(id)?.contact ?? core.relayDownloads.get(id);
    const incoming = from ? getMessage(id, from) : undefined;
    const kind = incoming?.kind;
    const big = (incoming?.file_size ?? 0) >= TRANSFER_SERVICE_MIN_BYTES;
    if (from && kind !== 'avatar' && kind !== 'wallpaper' && (AppState.currentState !== 'active' || big)) {
      showFileProgress(id, getDisplayName(from, core.names.get(from) ?? 'Nébula'), value);
    }
  }
}

// Lit le fichier morceau par morceau : il n'est jamais chargé en entier en mémoire.
// chunk : taille des morceaux demandée par le receveur (CHUNK_BYTES pour une ancienne version).
export async function streamFile(core: ChatCore, contact: string, id: string, from: number, chunk = CHUNK_BYTES) {
  const peer = core.links.get(contact)?.peer;
  const message = getMessage(id, contact);
  if (!peer || message?.mine !== 1 || !message.file_uri || !message.file_key || core.sendingFiles.has(id)) return;
  if (message.status === 'delivered' || message.status === 'read' || message.status === 'refused') return;
  // Nébula : en cours de dépôt dans le relais : le destinataire le recevra de là (une demande directe
  // arrivée entre-temps est ignorée, elle repartira à la prochaine offre si besoin).
  if (core.relaying.has(id)) return;

  core.sendingFiles.add(id);
  core.sendChunkSizes.set(id, chunk);
  holdSendService(core, contact, message.file_size ?? 0);
  const windowChunks = Math.max(SEND_WINDOW_CHUNKS * CHUNK_BYTES, SEND_WINDOW_BYTES) / chunk;
  const size = message.file_size ?? 0;
  const idBytes = from_base64(id);
  const key = from_base64(message.file_key);
  const context = fileContext(id);
  const epoch = peer.epoch;
  const uri = message.file_uri;
  let reader: StoredReader | null = null;
  core.confirmedChunks.set(id, from);
  try {
    // Le fichier est déchiffré morceau par morceau (lot 2.3), puis rechiffré avec la clé du transfert.
    reader = openStored(uri);
    let index = from;
    // Lu par paquets de plusieurs morceaux : un accès disque par morceau ralentirait tout.
    const batchBytes = Math.max(DISK_BATCH_BYTES, chunk * 8);
    while (index * chunk < size) {
      // Le message a été supprimé pendant l'envoi, ou l'autre a refusé le fichier : on arrête.
      const current = getMessage(id, contact);
      if (!current || current.status === 'refused') return;
      const batch = await reader.read(index * chunk, Math.min(batchBytes, size - index * chunk));
      if (batch.length === 0) throw new Error('Fin de fichier inattendue');
      for (let offset = 0; offset < batch.length; offset += chunk) {
        // Nébula : le receveur a redemandé la suite : cet envoi s'arrête, le suivant part de là (finally).
        if (core.restartFrom.has(id)) return;
        const data = batch.subarray(offset, offset + chunk);
        const plain = new Uint8Array(CHUNK_INDEX_BYTES + data.length);
        new DataView(plain.buffer).setUint32(0, index);
        plain.set(data, CHUNK_INDEX_BYTES);
        let confirmed = core.confirmedChunks.get(id) ?? from;
        let since = Date.now();
        let checked = Date.now();
        while (index - (core.confirmedChunks.get(id) ?? from) >= windowChunks) {
          if (!peer.isCurrent(epoch) || core.restartFrom.has(id)) return;
          // Nébula : le receveur n'avance plus (il a basculé sur le relais, ou sa connexion est morte
          // sans qu'on le sache) : on arrête au lieu de garder l'app éveillée pour rien. Il redemandera
          // la suite s'il en a besoin. Pareil si le fichier a été reçu, refusé ou supprimé entre-temps.
          const now = Date.now();
          if ((core.confirmedChunks.get(id) ?? from) !== confirmed) {
            confirmed = core.confirmedChunks.get(id) ?? from;
            since = now;
          } else if (now - since > STALLED_SEND_MS) {
            log.warn('envoi du fichier sans réponse, arrêté');
            return;
          }
          if (now - checked > 1000) {
            checked = now;
            const status = getMessage(id, contact)?.status;
            if (!status || status === 'delivered' || status === 'read' || status === 'refused') return;
          }
          // Attente native : app quittée écran éteint, setTimeout s'arrête et l'envoi restait figé.
          await backgroundSleep(WINDOW_POLL_MS);
        }
        const sealed = sealBytes(plain, key, context);
        const packet = new Uint8Array(FILE_ID_BYTES + sealed.length);
        packet.set(idBytes, 0);
        packet.set(sealed, FILE_ID_BYTES);
        if (!(await peer.sendChunk(epoch, packet))) return;
        index += 1;
      }
    }
  } catch (e) {
    log.warn('envoi du fichier', e);
  } finally {
    reader?.close();
    core.sendingFiles.delete(id);
    core.confirmedChunks.delete(id);
    core.sendChunkSizes.delete(id);
    // Nébula : une demande de la suite arrivée pendant cet envoi : il repart de là, sur la connexion
    // actuelle (celle de cet envoi a pu être remplacée).
    const restart = core.restartFrom.get(id);
    core.restartFrom.delete(id);
    if (restart) streamFile(core, contact, id, restart.from, restart.chunk).catch((e) => log.warn('envoi du fichier', e));
    // Sinon, une connexion qui a remplacé celle de cet envoi n'a pas reçu l'offre (sautée tant que
    // l'envoi tournait) : elle part maintenant. Déjà partie dans cette connexion : rien ne change.
    else {
      flush(core, contact);
      releaseSendService(core);
    }
  }
}

// Nébula : redemande la suite des réceptions directes figées (voir STALLED_RECEIVE_MS). Appelée
// régulièrement, au premier plan comme en arrière-plan.
export function resumeStalledFiles(core: ChatCore) {
  const now = Date.now();
  for (const [id, incoming] of core.incomingFiles) {
    if (now - incoming.touchedAt < STALLED_RECEIVE_MS) continue;
    const link = core.links.get(incoming.contact);
    if (link?.status !== 'connected') continue;
    incoming.touchedAt = now;
    log.info('réception figée, suite redemandée');
    link.peer.send(resumeRequest(id, incoming));
  }
}

function resumeRequest(id: string, incoming: IncomingFile) {
  return { type: 'file-resume', id, from: incoming.next, ...(incoming.chunk !== CHUNK_BYTES ? { chunk: incoming.chunk } : {}) };
}

export function receiveFileOffer(core: ChatCore, contact: string, data: Payload) {
  const peer = core.links.get(contact)?.peer;
  const size = data.size;
  if (!peer || !isValidFileId(data.id) || typeof data.name !== 'string' || !isFileKind(data.kind)) return;
  if (!isCount(size) || size > MAX_FILE_BYTES) return;
  if (typeof data.key !== 'string' || from_base64(data.key).length !== FILE_KEY_BYTES) return;

  // Le même fichier arrive par le relais : on ne le reçoit pas une deuxième fois en direct.
  // Nébula : sauf si le téléchargement depuis le relais a échoué et attend son prochain essai : le
  // direct, là maintenant, va plus vite (les deux ne tournent jamais en même temps).
  if (getRelayIncoming(data.id, contact) && (core.relaying.has(data.id) || (core.relayRetryAt.get(data.id) ?? 0) <= Date.now())) return;
  if (data.wire === WIRE_CHUNK_BYTES) core.offeredWire.set(data.id, WIRE_CHUNK_BYTES);
  const existing = getMessage(data.id, contact);
  if (existing?.status === 'refused') {
    peer.send({ type: 'file-refused', id: data.id });
    return;
  }
  // Proposé et pas encore accepté : il attend notre accord.
  if (existing?.status === 'offered') return;
  if (existing && existing.status !== 'receiving') {
    peer.send({ type: 'file-done', id: data.id });
    return;
  }

  if (!existing) {
    // Un fichier trop lourd ne s'installe pas tout seul : on demande, ou on refuse (photo de profil, fond).
    const decision = decideOffer(data.kind, size, getPendingIncomingBytes(contact));
    if (decision === 'refuse') {
      log.warn('fichier refusé (trop lourd)', `${data.kind} ${size}`);
      peer.send({ type: 'file-refused', id: data.id });
      return;
    }
    addMessage({
      id: data.id,
      contact,
      mine: 0,
      text: data.name.slice(0, 255),
      status: decision === 'ask' ? 'offered' : 'receiving',
      created_at: Date.now(),
      kind: data.kind,
      file_uri: storedFile(data.id).uri,
      file_size: size,
      file_mime: typeof data.mime === 'string' ? data.mime.slice(0, 255) : null,
      file_key: data.key,
      from_camera: data.camera === true ? 1 : 0,
      forwarded: data.forwarded === true ? 1 : 0,
      conn_session: core.sessionFor(contact),
      meta: encodeMeta(sanitizeMeta(data.meta)),
      album: isValidFileId(data.album) ? data.album : null,
      reply_to: replyToOf(data),
      expires_at: expiryFor(Date.now(), validTtl(data.ttl)),
      view_once: data.once === true && (data.kind === 'image' || data.kind === 'video') ? 1 : 0,
    });
    if (decision === 'ask') {
      const message = getMessage(data.id, contact);
      if (message && AppState.currentState !== 'active') notifyMessage(core, contact, message.created_at);
      core.notify();
      return;
    }
    // Photo ou vidéo avec sa mini-preview floue (arrivée dans l'annonce, avant les paquets) : la
    // notification part tout de suite et la montre, sans attendre la fin du fichier.
    const announced = getMessage(data.id, contact);
    if (announced && hasPreview(announced) && AppState.currentState !== 'active') notifyMessage(core, contact, announced.created_at);
  } else if (existing.file_size !== size) {
    // L'expéditeur a corrigé la taille annoncée : on attend la vraie.
    setFileSize(data.id, contact, size);
  }
  queueStartReceiving(core, contact, data.id, size);
}

// Nébula : l'ouverture du fichier passe dans la file d'écriture, après la fermeture d'une réception
// précédente du même fichier (connexion coupée, app réveillée en arrière-plan puis rendormie). Sans
// cela, la reprise pouvait lire le fichier pendant que l'ancienne écriture n'était pas finie : la
// taille tombait au milieu d'un morceau, le fichier repartait de zéro avec une nouvelle clé, et la fin
// de l'ancienne écriture (chiffrée avec l'ancienne clé) s'y mélangeait. Le vocal reçu app fermée
// devenait illisible.
function queueStartReceiving(core: ChatCore, contact: string, id: string, size: number) {
  core.writeQueue = core.writeQueue
    .then(() => startReceiving(core, contact, id, size))
    .catch((e) => log.warn('reprise du fichier', e));
}

// Ouvre (ou reprend) l'écriture du fichier et demande la suite à l'expéditeur.
function startReceiving(core: ChatCore, contact: string, id: string, size: number) {
  const peer = core.links.get(contact)?.peer;
  const message = getMessage(id, contact);
  // Nébula : en cours de téléchargement depuis le relais : pas de seconde écriture du même fichier.
  if (!peer || !message?.file_key || core.relaying.has(id)) return;
  let incoming = core.incomingFiles.get(id);
  if (!incoming) {
    const file = storedFile(id);
    let partialSize = 0;
    if (file.exists) {
      const partial = file.open(FileMode.ReadOnly);
      partialSize = partial.size ?? 0;
      partial.close();
    }
    if (sealedLength(size, STORE_CHUNK_BYTES) - partialSize > Paths.availableDiskSpace) {
      log.warn('pas assez de place pour recevoir un fichier');
      return;
    }
    // Reprise : les morceaux déjà écrits (chiffrés sur le disque) ne sont pas redemandés.
    const writer = createStored(id, size, true);
    // Gros morceaux si l'expéditeur les connaît et que la reprise tombe juste sur l'un d'eux.
    const wire = core.offeredWire.get(id);
    const chunk = wire && writer.written % wire === 0 ? wire : CHUNK_BYTES;
    const next = Math.floor(writer.written / chunk);
    // En cas de reprise, la clé du transfert reste celle du début du fichier.
    incoming = { contact, key: from_base64(message.file_key), writer, size, chunk, next, received: writer.written >= size ? size : next * chunk, pending: [], pendingBytes: 0, startedAt: Date.now(), touchedAt: Date.now() };
    core.incomingFiles.set(id, incoming);
  }

  if (incoming.received >= size) finishFile(core, contact, id, incoming);
  else {
    incoming.touchedAt = Date.now();
    peer.send(resumeRequest(id, incoming));
  }
  core.notify();
}

// Nébula : un fichier en réception que le relais n'a plus : demandé tout de suite en direct si l'autre
// est connecté (sinon à sa prochaine offre). Morceaux de taille classique : on ne sait pas si sa version
// connaît les gros.
export function requestDirect(core: ChatCore, contact: string, id: string) {
  const message = getMessage(id, contact);
  if (message?.mine !== 0 || message.status !== 'receiving' || message.file_size === null || core.links.get(contact)?.status !== 'connected') return;
  queueStartReceiving(core, contact, id, message.file_size);
}

// Fichier proposé accepté : la réception démarre tout de suite si l'autre est connecté, sinon à sa
// prochaine offre (il la renvoie à chaque connexion).
export function acceptFile(core: ChatCore, contact: string, id: string) {
  setIncomingStatus(id, contact, 'offered', 'receiving');
  const message = getMessage(id, contact);
  if (message?.status === 'receiving' && message.file_size !== null) queueStartReceiving(core, contact, id, message.file_size);
  core.notify();
}

export function refuseFile(core: ChatCore, contact: string, id: string) {
  setIncomingStatus(id, contact, 'offered', 'refused');
  core.links.get(contact)?.peer.send({ type: 'file-refused', id });
  core.notify();
}

export async function receiveChunk(core: ChatCore, contact: string, bytes: Uint8Array) {
  const id = to_base64(bytes.slice(0, FILE_ID_BYTES));
  const incoming = core.incomingFiles.get(id);
  if (incoming?.contact !== contact) return;

  // Le numéro est chiffré avec les données, et le contexte contient l'id : un morceau ne peut pas être déplacé.
  const plain = openBytes(bytes.slice(FILE_ID_BYTES), incoming.key, fileContext(id));
  const index = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint32(0);
  if (index !== incoming.next) return;

  incoming.touchedAt = Date.now();
  const data = plain.slice(CHUNK_INDEX_BYTES);
  // Un morceau plus gros que la taille convenue : on ne l'écrit pas (la reprise tomberait faux).
  if (data.length > incoming.chunk) return;
  // Plus gros que la taille annoncée : on coupe, le fichier ne remplira pas le téléphone.
  if (incoming.received + data.length > incoming.size) {
    log.warn("fichier plus gros qu'annoncé, réception coupée");
    dropIncomingFile(core, contact, id);
    deleteFileAndKey(storedFile(id).uri);
    setIncomingStatus(id, contact, 'receiving', 'refused');
    core.links.get(contact)?.peer.send({ type: 'file-refused', id });
    core.notify();
    return;
  }
  incoming.pending.push(data);
  incoming.pendingBytes += data.length;
  incoming.next += 1;
  incoming.received += data.length;
  const complete = incoming.received >= incoming.size;
  if (complete || incoming.pendingBytes >= DISK_BATCH_BYTES) {
    await writePending(incoming);
    if (!complete) core.links.get(contact)?.peer.send({ type: 'file-ack', id, next: incoming.next });
  }
  if (complete) finishFile(core, contact, id, incoming);
  else setProgress(core, id, incoming.received / incoming.size);
}

async function writePending(incoming: IncomingFile) {
  if (incoming.pendingBytes === 0) return;
  const batch = new Uint8Array(incoming.pendingBytes);
  let offset = 0;
  for (const data of incoming.pending) {
    batch.set(data, offset);
    offset += data.length;
  }
  incoming.pending = [];
  incoming.pendingBytes = 0;
  await incoming.writer.append(batch);
}

function finishFile(core: ChatCore, contact: string, id: string, incoming: IncomingFile) {
  incoming.writer.close();
  // Journal de diagnostic (sans contenu) : taille, durée et débit moyen, pour mesurer avant d'optimiser.
  if (incoming.startedAt) {
    const ms = Math.max(1, Date.now() - incoming.startedAt);
    log.info('transfert reçu', `${incoming.size} octets en ${ms} ms (${(incoming.size / 1048.576 / ms).toFixed(2)} Mo/s)`);
  }
  core.incomingFiles.delete(id);
  core.offeredWire.delete(id);
  core.progress.delete(id);
  clearFileProgress(id);
  const foreground = AppState.currentState === 'active';
  finishIncomingFile(id, contact, foreground && core.isReading(contact) ? 'read-pending' : 'delivered');
  // Nébula : reçu en direct alors qu'il attendait aussi dans le relais : la copie du relais est libérée.
  const relayed = getRelayIncoming(id, contact);
  if (relayed) {
    deleteRelayIncoming(id, contact);
    deleteRelay(relayed.file_id).catch((e) => log.warn('suppression du relais', e));
  }
  core.links.get(contact)?.peer.send({ type: 'file-done', id });
  flush(core, contact);
  const message = getMessage(id, contact);
  if (message?.kind === 'wallpaper') {
    setConversationSetting(contact, 'wallpaper_uri', message.file_uri);
  } else if (message?.kind === 'avatar') {
    setContactProfileField(contact, 'photo_uri', message.file_uri);
    deleteOldAvatars(contact, 0, id);
  }
  // Déjà notifiée à l'arrivée de sa mini-preview : pas une seconde fois (ni un second son).
  if (!foreground && message && message.kind !== 'avatar' && !hasPreview(message)) notifyMessage(core, contact);
  core.notify();
}

export function closeIncomingFiles(core: ChatCore) {
  // Ce qui attend encore d'être écrit passe après les écritures en cours : rien n'est perdu.
  const ids = [...core.incomingFiles.keys()];
  const files = [...core.incomingFiles.values()];
  // Coupé en pleine réception, app fermée : la barre disparaît et on le dit.
  if (files.length > 0 && AppState.currentState !== 'active') showFilePaused();
  else ids.forEach(clearFileProgress);
  core.incomingFiles.clear();
  core.writeQueue = core.writeQueue
    .then(async () => {
      for (const incoming of files) {
        await writePending(incoming);
        incoming.writer.close();
      }
    })
    .catch((e) => log.warn('écriture du fichier', e));
}
