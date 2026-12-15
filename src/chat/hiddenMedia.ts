import { readJson, useCoupleVersion, writeJson } from '../couple/store';
import { Message } from './database';

// Médias masqués de la galerie (appui long → Masquer) : ils ne s'affichent plus dans la galerie, la
// fiche du contact ni la carte des médias récents, mais restent dans la conversation. La liste ne
// quitte pas ce téléphone ; la galerie a une vue « Masqués » pour les réafficher.
const KEY = 'app.hiddenMedia';

const hiddenIds = () => new Set(readJson<string[]>(KEY, []));

export function setMediaHidden(ids: string[], hidden: boolean) {
  const set = hiddenIds();
  for (const id of ids) {
    if (hidden) set.add(id);
    else set.delete(id);
  }
  writeJson(KEY, [...set]);
}

// Le filtre à jour (se redessine quand la liste change).
export function useHiddenMedia() {
  useCoupleVersion();
  const set = hiddenIds();
  return {
    isHidden: (message: Message) => set.has(message.id),
    visible: (messages: Message[]) => messages.filter((message) => !set.has(message.id)),
  };
}
