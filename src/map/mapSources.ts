import { forgetMapResource, hasMapTile, mapTileSources } from '../../modules/pear-native';
import { getSetting, setSetting } from '../chat/database';
import { log } from '../log';
import { tileAt } from './region';

// D'où viennent les tuiles gardées sur le téléphone. Le serveur de cartes date ses tuiles : leur adresse
// change à chaque mise à jour de la carte du monde. MapLibre ne retient qu'une seule adresse à la fois ;
// un nouveau téléchargement pouvait donc rendre invisibles toutes les tuiles déjà là (routes disparues),
// ou en demander d'une version que le serveur n'a plus (tuiles vides). Ici, la carte est dessinée à partir
// des adresses réellement présentes dans la base, toutes versions confondues.
export type TileSource = { url: string; maxZoom: number };

const KEY = 'map_tile_sources';
const TILE_JSON = 'https://tiles.openfreemap.org/planet';
// Au-delà, les plus anciennes versions sont ignorées : chaque version redessine toutes les couches.
const MAX_SOURCES = 3;
const DETAIL_ZOOM = 14;

function saved(): TileSource[] {
  try {
    const value = JSON.parse(getSetting(KEY) ?? '[]') as TileSource[];
    return Array.isArray(value) ? value.filter((item) => typeof item?.url === 'string' && typeof item?.maxZoom === 'number') : [];
  } catch {
    return [];
  }
}

let sources: TileSource[] | null = null;
const listeners = new Set<() => void>();

export function getTileSources(): TileSource[] {
  sources ??= saved();
  return sources;
}

export function subscribeTileSources(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// La plus récente en dernier (l'adresse contient la date) : elle se dessine par-dessus les autres.
export function pickSources(found: TileSource[]): TileSource[] {
  return [...found].sort((a, b) => (a.url < b.url ? -1 : 1)).slice(-MAX_SOURCES);
}

export async function refreshTileSources() {
  try {
    const found = await mapTileSources();
    if (!found) return;
    const next = pickSources(found);
    if (JSON.stringify(next) === JSON.stringify(getTileSources())) return;
    sources = next;
    setSetting(KEY, JSON.stringify(next));
    listeners.forEach((listener) => listener());
  } catch (e) {
    log.warn('carte', e);
  }
}

// Le détail rue par rue est-il vraiment lisible ici ? Sans réponse de la base, on suppose que oui.
export async function isDetailReadable(point: { latitude: number; longitude: number }) {
  const { x, y } = tileAt(point, DETAIL_ZOOM);
  return (await hasMapTile(DETAIL_ZOOM, x, y).catch(() => null)) !== false;
}

// Avant un téléchargement : la version du jour sera redemandée au serveur.
export async function forgetTileVersion() {
  await forgetMapResource(TILE_JSON).catch((e) => log.warn('carte', e));
}
