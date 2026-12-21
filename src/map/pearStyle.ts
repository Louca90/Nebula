import type { LayerSpecification, StyleSpecification } from '@maplibre/maplibre-react-native';

import type { TileSource } from './mapSources';

// Le style de carte de Pear, en deux versions qui suivent le thème. Sombre (planche « Carte ») : un fond
// vert très sombre, des routes à peine plus claires, l'eau en bleu nuit, les parcs en vert profond.
// Clair : un fond crème à peine vert, des routes blanches, l'eau bleu pâle, les parcs vert tendre.
// Les noms restent discrets dans les deux. Il réutilise
// la source et la police des styles d'OpenFreeMap téléchargés avec la zone : tout vient du téléphone,
// rien n'est demandé au réseau.

export type MapColors = typeof MAP_COLORS;

// Nébula (planche « Nébula · Carte ») : le fond noir violacé des planches, des routes violettes bien
// lisibles (de plus en plus claires avec leur importance), l'eau en violet nuit, les parcs en prune profond. Les noms restent discrets.
export const MAP_COLORS = {
  background: '#0B0914',
  park: '#151021',
  wood: '#130F1E',
  residential: '#0F0C18',
  water: '#1D1E46',
  waterway: '#1D1E46',
  building: '#1A1526',
  minor: '#3D3455',
  major: '#51456F',
  motorway: '#6F5DA0',
  rail: '#2B253B',
  label: '#A79FBC',
  labelStrong: '#D0C8E2',
  halo: '#0B0914',
};

export const MAP_COLORS_LIGHT: MapColors = {
  background: '#F3F4EE',
  park: '#DCE8CF',
  wood: '#E1EBD6',
  residential: '#EEEFE8',
  water: '#CFE0EA',
  waterway: '#C3D7E3',
  building: '#E6E7E0',
  minor: '#FFFFFF',
  major: '#FFFFFF',
  motorway: '#FBF6E6',
  rail: '#DCDDD6',
  label: '#7A8479',
  labelStrong: '#4F5A50',
  halo: '#F3F4EE',
};

const ROAD_WIDTH = (base: number) => ['interpolate', ['exponential', 1.5], ['zoom'], 10, base * 0.4, 14, base, 18, base * 4] as unknown as number;

const ATTRIBUTION = '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://openmaptiles.org">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';

// Une source par version des tuiles gardées (voir mapSources.ts) : chaque couche est dessinée pour chacune.
// Rien de connu encore : l'adresse générale, comme avant.
function withSources(style: StyleSpecification, tiles: readonly TileSource[]): StyleSpecification {
  if (tiles.length === 0) return style;
  const ids = tiles.map((_, index) => `tuiles-${index}`);
  return {
    ...style,
    sources: Object.fromEntries(tiles.map(({ url, maxZoom }, index) => [ids[index], { type: 'vector' as const, tiles: [url], minzoom: 0, maxzoom: Math.min(14, maxZoom), attribution: ATTRIBUTION }])),
    layers: style.layers.flatMap((layer) => (layer.type === 'background' ? [layer] : ids.map((source) => ({ ...layer, id: `${layer.id}-${source}`, source }) as LayerSpecification))),
  };
}

function styleFor(MAP_COLORS: MapColors, name: string): StyleSpecification {
  return {
  version: 8,
  name,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': MAP_COLORS.background } },
    { id: 'residential', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', filter: ['==', ['get', 'class'], 'residential'], paint: { 'fill-color': MAP_COLORS.residential } },
    { id: 'wood', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland']]], paint: { 'fill-color': MAP_COLORS.wood } },
    { id: 'park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': MAP_COLORS.park } },
    { id: 'landuse-park', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['park', 'cemetery', 'pitch', 'garden']]], paint: { 'fill-color': MAP_COLORS.park } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': MAP_COLORS.water } },
    { id: 'waterway', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway', paint: { 'line-color': MAP_COLORS.waterway, 'line-width': ROAD_WIDTH(2) } },
    { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': MAP_COLORS.building } },
    { id: 'rail', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': MAP_COLORS.rail, 'line-width': ROAD_WIDTH(1.5) } },
    {
      // Chemins et allées : un trait fin, pour que les vraies rues ressortent.
      id: 'road-path',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['track', 'path']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MAP_COLORS.minor, 'line-width': ROAD_WIDTH(1.3) },
    },
    {
      id: 'road-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MAP_COLORS.minor, 'line-width': ROAD_WIDTH(4) },
    },
    {
      id: 'road-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MAP_COLORS.major, 'line-width': ROAD_WIDTH(8) },
    },
    {
      id: 'road-motorway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'motorway'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MAP_COLORS.motorway, 'line-width': ROAD_WIDTH(11) },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 14,
      layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 },
      paint: { 'text-color': MAP_COLORS.label, 'text-halo-color': MAP_COLORS.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'place',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'neighbourhood']]],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': ['match', ['get', 'class'], 'city', 15, 'town', 13, 12] },
      paint: { 'text-color': MAP_COLORS.labelStrong, 'text-halo-color': MAP_COLORS.halo, 'text-halo-width': 1.4 },
    },
  ],
  };
}

export const PEAR_MAP_STYLE = styleFor(MAP_COLORS, 'Pear');
export const PEAR_MAP_STYLE_LIGHT = styleFor(MAP_COLORS_LIGHT, 'Pear clair');

export const mapStyleOf = (dark: boolean, tiles: readonly TileSource[]) => withSources(dark ? PEAR_MAP_STYLE : PEAR_MAP_STYLE_LIGHT, tiles);
export const mapColorsOf = (dark: boolean) => (dark ? MAP_COLORS : MAP_COLORS_LIGHT);
