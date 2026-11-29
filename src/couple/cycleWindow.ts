import { dayKey } from './cycleMath';
import type { CycleData } from './cycle';

// Nébula : la copie du cycle qui passe par un push. Un push FCM tient en 4 Ko ; avec un an de règles,
// les douleurs et les prises de la semaine, la copie entière dépasse vite, et elle restait alors dans
// la file jusqu'à une connexion directe (lui gardait l'ancien début de règles). Le push emporte donc
// la fin de l'historique qui tient, avec ses bornes :
//   since      : règles qui commencent à partir de ce jour et douleurs de ces jours (la suite est complète)
//   medsSince  : prises de médicaments à partir de cet instant
// Le téléphone qui reçoit garde sa propre copie avant les bornes, et prend celle reçue après.

export type CycleWindow = { since?: number; medsSince?: number };

// Le contenu d'un événement (sans le chiffrement) qui tient sûrement dans un push : environ 250
// caractères fixes plus 4/3 du texte chiffré, pour une limite de 3 500 (src/chat/pushPayload.ts).
export const PUSH_BODY_BUDGET = 2100;

const DAY_MS = 24 * 3600 * 1000;

// La copie partielle à envoyer (avec ses bornes), ou null si même la plus petite ne tient pas.
// `size` mesure l'événement complet pour une copie donnée.
export function windowedCycle<T extends object>(data: T & Pick<CycleData, 'periods' | 'pain' | 'meds'>, size: (copy: T & CycleWindow) => number, budget = PUSH_BODY_BUDGET): (T & CycleWindow) | null {
  if (size(data) <= budget) return data;
  const periods = [...data.periods].sort((a, b) => a.start - b.start);
  const meds = [...(data.meds ?? [])].sort((a, b) => a.at - b.at);
  const cut = (from: number) => {
    // La borne est le lendemain des règles précédentes : une règle corrigée entre les deux (début
    // déplacé) est remplacée, pas doublée.
    const since = from > 0 ? periods[from - 1].start + DAY_MS : undefined;
    const pain = since === undefined ? data.pain : Object.fromEntries(Object.entries(data.pain).filter(([key]) => key >= dayKey(since)));
    return { ...data, periods: periods.slice(from), pain, since };
  };
  // D'abord les règles les plus anciennes, jusqu'à ne garder que les dernières.
  let copy = cut(0);
  for (let from = 1; from < periods.length && size(copy) > budget; from += 1) copy = cut(from);
  if (size(copy) <= budget) return copy;
  // Ensuite les prises de médicaments les plus anciennes.
  for (let from = 1; from <= meds.length; from += 1) {
    const withMeds = { ...copy, meds: meds.slice(from), medsSince: meds[from - 1].at + 1 };
    if (size(withMeds) <= budget) return withMeds;
  }
  return null;
}

// Fusionne une copie partielle reçue avec celle de ce téléphone (avant les bornes, la sienne reste).
export function mergeWindow(local: CycleData, incoming: CycleData, window: CycleWindow): CycleData {
  const { since, medsSince } = window;
  const periods = since === undefined ? incoming.periods : [...local.periods.filter((period) => period.start < since), ...incoming.periods];
  const pain =
    since === undefined ? incoming.pain : { ...Object.fromEntries(Object.entries(local.pain).filter(([key]) => key < dayKey(since))), ...incoming.pain };
  const meds = medsSince === undefined ? incoming.meds : [...(local.meds ?? []).filter((dose) => dose.at < medsSince), ...incoming.meds];
  return { ...incoming, periods: periods.sort((a, b) => a.start - b.start), pain, meds: meds.sort((a, b) => a.at - b.at) };
}
