import { Directory, File } from 'expo-file-system';

import { saveToDownloads } from '../modules/pear-native';
import { t } from './i18n';
import { log } from './log';

// Le dossier Téléchargements, proposé en premier par le sélecteur d'Android (si on doit l'ouvrir).
const DOWNLOADS = 'content://com.android.externalstorage.documents/tree/primary%3ADownload';

// Le nom lisible d'un dossier choisi dans le sélecteur : « …/tree/primary%3ADownload%2FNebula » → « Nebula ».
export function folderLabel(uri: string): string {
  let name = uri.split('/').pop() ?? '';
  try {
    name = decodeURIComponent(name);
  } catch {
    // Nom mal encodé : gardé tel quel.
  }
  return name.split(/[:/]/).filter(Boolean).pop() || t('erreur.dossierTelechargements');
}

// Nébula : enregistre une copie du fichier sur le téléphone, sans passer par « Partager ». Android 10 et
// plus : tout droit dans Téléchargements, sans rien demander. Sinon (ou si ça échoue), dans un dossier
// choisi : depuis Android 11, le sélecteur refuse Téléchargements lui-même, il faut y créer un dossier.
// La copie se fait côté natif, par flux : une sauvegarde de plusieurs centaines de Mo ne passe jamais
// par la mémoire de l'app.
// Rend le nom du dossier, ou null si l'utilisateur a annulé.
export async function saveToFolder(uri: string, name: string, mimeType: string): Promise<string | null> {
  try {
    if (await saveToDownloads(uri, name, mimeType)) return t('erreur.dossierTelechargements');
  } catch (e) {
    log.warn('enregistrement dans Téléchargements', e);
  }
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync(DOWNLOADS);
  } catch (e) {
    // Sélecteur fermé sans choisir : ce n'est pas une erreur.
    log.info('enregistrement annulé', e instanceof Error ? e.message : String(e));
    return null;
  }
  // Copié dans le dossier (le fichier garde son nom) : la copie vers un fichier créé d'avance échouait,
  // expo-file-system le supprimant avant d'écrire dedans.
  await new File(uri).copy(folder, { overwrite: true });
  return folderLabel(folder.uri);
}
