import { getContactRows } from './database';
import { isSelf } from './self';
import { t } from '../i18n';

// Le nom affiché pour un contact, partout (conversation, notifications, profil, j'aime, appels…) : le
// pseudo qu'on lui a donné sur ce téléphone, jamais le nom que l'autre s'est choisi dans son profil
// (contact_profiles.name, reçu avec sa photo). Ses notes : « Notes ». Inconnu : le texte de repli.
export function getDisplayName(contact: string, fallback: string = t('app.contact')): string {
  if (isSelf(contact)) return t('notes.titre');
  const name = getContactRows().find((row) => row.public_key === contact)?.name?.trim();
  return name || fallback;
}
