import type { BackdropKind } from '../components/nebula';
import { readJson, useCoupleVersion, writeJson } from './store';

// Le fond à grain des conversations, choisi dans le Profil (planche « Réglages » : Fond des
// conversations). Soie est réservé au mode éphémère (planche « Fonds »).
export const CHAT_BACKDROPS: BackdropKind[] = ['aube', 'spot', 'horizon', 'amethyste', 'nuit', 'rose', 'lagune', 'braise', 'brume', 'eclipse'];
// « light » : pas d'image, la lumière de l'app (planche « Une seule lumière »). C'est le fond de départ, dans la
// conversation comme sur les pages. Les clés ont changé avec elle : un ancien choix ne la cache pas.
const KEY = 'couple.chatBackdrop2';
export type ChatBackdropKind = BackdropKind | 'light';

export function getChatBackdrop(): ChatBackdropKind {
  const saved = readJson<string>(KEY, 'light');
  return (CHAT_BACKDROPS as string[]).includes(saved) ? (saved as BackdropKind) : 'light';
}

export function setChatBackdrop(kind: ChatBackdropKind) {
  writeJson(KEY, kind);
}

export function useChatBackdrop(): ChatBackdropKind {
  useCoupleVersion();
  return getChatBackdrop();
}

// --- Fond des autres pages (Réglages → Apparence) ---
// Un choix pour toutes les pages, puis, page par page, un réglage qui l'emporte. Rien de choisi : chaque
// page garde son fond d'origine (Horizon, Améthyste, ou le fond uni). Gardé sur ce téléphone seulement.

export const PAGES = ['nous', 'accueil', 'pense', 'dates', 'cycle', 'medias', 'contact', 'appel', 'verrouillage', 'demandes', 'profil', 'reglages'] as const;
export type PageId = (typeof PAGES)[number];

// Le fond d'origine de chaque page (« light » : la lumière de l'app ; null : le fond uni du thème).
export type PageBackground = BackdropKind | 'light' | null;
const PAGE_DEFAULTS: Record<PageId, PageBackground> = {
  nous: 'light',
  accueil: null,
  pense: 'light',
  dates: 'light',
  cycle: 'light',
  medias: null,
  contact: 'light',
  appel: 'light',
  verrouillage: 'light',
  demandes: null,
  profil: 'light',
  reglages: null,
};

// « default » : rien de choisi (toutes les pages : le fond d'origine ; une page : le choix de toutes les
// pages). « none » : le fond uni, sans image.
export type PageChoice = BackdropKind | 'default' | 'none';
export const PAGE_BACKDROPS: BackdropKind[] = [...CHAT_BACKDROPS, 'soie'];
type PageSettings = { all: PageChoice; pages: Partial<Record<PageId, PageChoice>> };
const PAGES_KEY = 'app.pageBackdrops2';

const valid = (choice: unknown): choice is PageChoice =>
  choice === 'default' || choice === 'none' || (PAGE_BACKDROPS as unknown[]).includes(choice);

export function getPageSettings(): PageSettings {
  const saved = readJson<Partial<PageSettings>>(PAGES_KEY, {});
  const pages: Partial<Record<PageId, PageChoice>> = {};
  for (const page of PAGES) {
    const choice = saved.pages?.[page];
    if (valid(choice)) pages[page] = choice;
  }
  return { all: valid(saved.all) ? saved.all : 'default', pages };
}

export function setAllPagesBackdrop(choice: PageChoice) {
  writeJson(PAGES_KEY, { ...getPageSettings(), all: choice });
}

export function setPageBackdrop(page: PageId, choice: PageChoice) {
  const settings = getPageSettings();
  writeJson(PAGES_KEY, { ...settings, pages: { ...settings.pages, [page]: choice } });
}

// Le fond à afficher sur cette page : son propre réglage, sinon celui de toutes les pages, sinon le sien.
export function resolvePageBackdrop(page: PageId, settings: PageSettings = getPageSettings()): PageBackground {
  const own = settings.pages[page] ?? 'default';
  const choice = own !== 'default' ? own : settings.all;
  if (choice === 'none') return null;
  return choice === 'default' ? PAGE_DEFAULTS[page] : choice;
}

export function usePageSettings(): PageSettings {
  useCoupleVersion();
  return getPageSettings();
}

export function usePageBackdrop(page: PageId): PageBackground {
  return resolvePageBackdrop(page, usePageSettings());
}
