import { Directory, File } from 'expo-file-system';

import { log } from './log';

// Le dossier Téléchargements, proposé en premier par le sélecteur d'Android.
const DOWNLOADS = 'content://com.android.externalstorage.documents/tree/primary%3ADownload';

// Nébula : enregistre une copie du fichier dans un dossier choisi sur le téléphone (Téléchargements
// proposé d'abord), sans passer par « Partager ». La copie se fait côté natif, par flux : une
// sauvegarde de plusieurs centaines de Mo ne passe jamais par la mémoire de l'app.
// Rend le nom du dossier, ou null si l'utilisateur a annulé.
export async function saveToFolder(uri: string, name: string, mimeType: string): Promise<string | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync(DOWNLOADS);
  } catch (e) {
    // Sélecteur fermé sans choisir : ce n'est pas une erreur.
    log.info('enregistrement annulé', e instanceof Error ? e.message : String(e));
    return null;
  }
  const target = folder.createFile(name, mimeType);
  await new File(uri).copy(target, { overwrite: true });
  return folder.name;
}
