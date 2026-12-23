import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { addShareListener, setShareShortcuts, SharedMedia, takeSharedMedia } from '../../modules/pear-native';
import { getContactProfile, getLastMessage } from '../chat/database';
import { openMedia } from '../chat/media';
import { chat } from '../chat/manager';
import { t } from '../i18n';
import { log } from '../log';
import { Contact } from '../storage';
import { showDialog } from './dialog';

// Photos, vidéos, liens et fichiers partagés vers Nébula depuis la galerie ou une autre app : comme vous n'êtes que
// deux, tout part chez l'autre après une seule question, puis la conversation s'ouvre.
export function ShareReceiver({ contacts, ready, onSent }: { contacts: Contact[]; ready: boolean; onSent: (publicKey: string) => void }) {
  const partner = contacts.find((contact) => !contact.pending) ?? null;
  const receive = useRef<(items: SharedMedia[]) => void>(() => {});

  const check = useCallback(() => {
    takeSharedMedia()
      .then((items) => items.length > 0 && receive.current(items))
      .catch((e) => log.warn('partage reçu', e));
  }, []);

  // L'autre est proposé directement dans le menu Partager d'Android.
  const recent = contacts
    .filter((contact) => !contact.pending)
    .map((contact) => ({ key: contact.publicKey, name: contact.name, at: getLastMessage(contact.publicKey)?.created_at ?? 0 }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 1);
  // Chaque raccourci porte la photo de profil du contact : le menu Partager l'affiche en grand, avec la
  // petite icône de Pear en badge. La photo, chiffrée sur le disque, est lue depuis sa copie déchiffrée.
  const recentJson = JSON.stringify(recent.map(({ key, name }) => ({ key, name, photo: getContactProfile(key).photo_uri })));
  useEffect(() => {
    if (!ready) return;
    const wanted: { key: string; name: string; photo: string | null }[] = JSON.parse(recentJson);
    let cancelled = false;
    Promise.all(
      wanted.map(async ({ key, name, photo }) => {
        try {
          const path = photo ? decodeURI((await openMedia(photo, { scope: 'app' })).replace(/^file:[/][/]/, '')) : undefined;
          return { key, name, photo: path };
        } catch (e) {
          log.warn('photo du raccourci', e);
          return { key, name };
        }
      }),
    )
      .then((shortcuts) => (cancelled ? undefined : setShareShortcuts(shortcuts)))
      .catch((e) => log.warn('raccourcis de partage', e));
    return () => {
      cancelled = true;
    };
  }, [ready, recentJson]);

  useEffect(() => {
    if (!ready) return;
    check();
    const share = addShareListener(check);
    const state = AppState.addEventListener('change', (next) => next === 'active' && check());
    return () => {
      share.remove();
      state.remove();
    };
  }, [ready, check]);

  const send = async (key: string, items: SharedMedia[]) => {
    try {
      for (const item of items) {
        // Un texte ou un lien partagé devient un message.
        if (item.text) {
          chat.send(key, item.text);
          continue;
        }
        // Photo, vidéo, ou n'importe quel autre fichier (envoyé comme document, avec son nom).
        const video = item.mime.startsWith('video/');
        const image = item.mime.startsWith('image/') && item.mime !== 'image/svg+xml';
        await chat.sendFile(key, {
          uri: item.uri,
          name: video ? 'video.mp4' : image ? 'photo.jpg' : (item.name ?? t('partage.fichier')),
          size: item.size,
          mime: item.mime,
          kind: video ? 'video' : image ? 'image' : 'file',
        });
      }
      onSent(key);
    } catch (e) {
      showDialog(t('chat.envoiImpossible'), String(e));
    }
  };
  receive.current = (items) => {
    if (!partner) return;
    // Choisi par son nom dans le menu Partager : pas besoin de redemander.
    if (items[0].contact === partner.publicKey) {
      send(partner.publicKey, items);
      return;
    }
    showDialog(
      t('lumiere.partagerQuestion', { nom: partner.name }),
      items.length > 1 ? t('lumiere.partagerElements', { n: items.length }) : undefined,
      [
        { label: t('commun.annuler'), style: 'cancel' },
        { label: t('editeur.envoyer'), onPress: () => send(partner.publicKey, items) },
      ],
      { icon: 'send' },
    );
  };

  return null;
}
