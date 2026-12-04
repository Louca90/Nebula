import { File, Paths } from 'expo-file-system';

import { blurCover } from '../../../modules/pear-native';
import { describeMessage, getContactProfile, getMutedKinds, getNotificationMessages, Message } from '../database';
import { openMedia } from '../media';
import { parseMeta } from '../meta';
import { trailingMediaRun } from '../mediaRun';
import { coverFile, deleteCover, showMessageNotification } from '../notifications';
import { t } from '../../i18n';

import { ChatCore } from './core';
import { log } from '../../log';
import { getDisplayName } from '../displayName';

// Remet à jour la notification de la conversation : les messages non lus, et nos réponses envoyées
// depuis la notification après le premier d'entre eux.
// Les types coupés pour cette conversation ne préviennent pas : si le dernier message reçu en est un,
// pas de notification ; sinon ils sont retirés du résumé.
export function notifyMessage(core: ChatCore, contact: string, since?: number) {
  const muted = getMutedKinds(contact);
  const messages = getNotificationMessages(contact, since);
  const lastReceived = [...messages].reverse().find((message) => message.mine === 0);
  if (!lastReceived || muted.includes(lastReceived.kind)) return;
  const visible = messages.filter((message) => !muted.includes(message.kind));
  const name = getDisplayName(contact, core.names.get(contact) ?? 'Nébula');
  const lines = visible.map((message) => ({ text: describeMessage(message), at: message.created_at, mine: message.mine === 1 }));
  // Une photo ou une vidéo reçue en dernier : « vous a envoyé une photo » (le nom est déjà le titre), les médias à la suite en une seule ligne.
  const run = trailingMediaRun(visible, visible.lastIndexOf(lastReceived));
  let cover: Message | undefined;
  if (run) {
    const last = visible.lastIndexOf(lastReceived);
    const { photos, videos } = run;
    const key = videos === 0 ? (photos === 1 ? 'photoDe' : 'photosDe') : photos === 0 ? (videos === 1 ? 'videoDe' : 'videosDe') : 'mediasDe';
    lines.splice(run.start, last - run.start + 1, { text: t(`notifications.${key}`, { n: photos + videos }), at: lastReceived.created_at, mine: false });
    // Jamais l'image d'un média à vue unique, même floue.
    // Pas encore arrivé : la mini-preview floue reçue avec l'annonce du fichier sert de couverture.
    cover = [...visible.slice(run.start, last + 1)].reverse().find((message) => !message.view_once && (arriving(message) ? !!parseMeta(message.meta).thumb : !!message.file_uri && message.status !== 'offered'));
  }
  // La photo du contact est chiffrée sur le disque (lot 2.3) : la notification lit sa copie déchiffrée.
  const photo = getContactProfile(contact).photo_uri;
  const opened = photo
    ? openMedia(photo, { scope: 'app' }).catch((e) => {
        log.warn('photo de la notification', e);
        return null;
      })
    : Promise.resolve(null);
  Promise.all([opened, makeCover(contact, cover)])
    .then(([uri, coverUri]) => showMessageNotification(contact, name, uri, lines, coverUri))
    .catch((e) => log.warn('notification', e));
}

// L'image floue du média (sur le téléphone, à partir de la copie déchiffrée) ; null si le fichier n'est
// pas encore arrivé ou si l'APK ne sait pas la faire : la notification reste alors sans image.
async function makeCover(contact: string, message: Message | undefined): Promise<string | null> {
  if (!message || !blurCover) {
    deleteCover(contact);
    return null;
  }
  if (arriving(message)) return thumbCover(contact, message);
  if (!message.file_uri) {
    deleteCover(contact);
    return null;
  }
  try {
    const source = await openMedia(message.file_uri, { mime: message.file_mime });
    return await blurCover(source, coverFile(contact).uri, message.kind === 'video');
  } catch (e) {
    log.warn('couverture floue', e);
    deleteCover(contact);
    return null;
  }
}

// Le fichier est annoncé mais pas encore là (ou attend d'être accepté).
const arriving = (message: Message) => message.status === 'receiving' || message.status === 'offered';

// La couverture faite depuis la mini-preview (quelques centaines d'octets, arrivée avant le fichier) :
// agrandie et floutée comme une vraie couverture.
async function thumbCover(contact: string, message: Message): Promise<string | null> {
  const thumb = parseMeta(message.meta).thumb;
  if (!thumb || !blurCover) {
    deleteCover(contact);
    return null;
  }
  const source = new File(Paths.cache, `couverture-${message.id.replace(/[^A-Za-z0-9]/g, '_')}.jpg`);
  try {
    source.write(Uint8Array.from(atob(thumb), (char) => char.charCodeAt(0)));
    return await blurCover(source.uri, coverFile(contact).uri, false);
  } catch (e) {
    log.warn('couverture de la mini-preview', e);
    deleteCover(contact);
    return null;
  } finally {
    try {
      if (source.exists) source.delete();
    } catch (e) {
      log.warn('couverture de la mini-preview', e);
    }
  }
}

// Une photo ou une vidéo (pas à vue unique) annoncée avec sa mini-preview floue.
export const hasPreview = (message: Message) =>
  (message.kind === 'image' || message.kind === 'video') && !message.view_once && !!parseMeta(message.meta).thumb;
