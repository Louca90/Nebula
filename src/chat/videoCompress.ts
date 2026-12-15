import { compressVideo } from '../../modules/pear-native';
import { VIDEO_SEND_BITRATE, VIDEO_SEND_SHORT_SIDE } from '../config';
import { log } from '../log';

// Nébula : recompression d'une vidéo avant l'envoi (HEVC, voir VIDEO_SEND_BITRATE). Une vidéo déjà
// légère (caméra de Nébula : 720p, 2,5 Mbit/s) part telle quelle, comme une compression qui ne
// gagnerait pas 15 %. Un échec (APK sans la fonction, encodeur absent, vidéo illisible) : la vidéo
// d'origine part, rien n'est bloqué.

export type CompressedVideo = { uri: string; size: number };

// La même vidéo envoyée à plusieurs contacts (caméra) n'est compressée qu'une fois : gardée tant que
// d'autres envois suivent (keepSource), rendue au dernier.
const shared = new Map<string, Promise<CompressedVideo | null>>();

export async function compressForSend(sourceUri: string, keepSource: boolean, onProgress: (progress: number) => void): Promise<CompressedVideo | null> {
  let pending = shared.get(sourceUri);
  if (!pending) {
    const started = Date.now();
    pending = compressVideo(sourceUri, VIDEO_SEND_SHORT_SIDE, VIDEO_SEND_BITRATE, onProgress)
      .then((result) => {
        if (result) log.info('vidéo compressée', `${result.size} octets en ${Date.now() - started} ms`);
        return result;
      })
      .catch((e) => {
        log.warn('compression de la vidéo, envoi de l’originale', e);
        return null;
      });
    if (keepSource) shared.set(sourceUri, pending);
  }
  const result = await pending;
  if (!keepSource) shared.delete(sourceUri);
  return result;
}
