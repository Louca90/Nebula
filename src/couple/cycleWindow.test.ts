import { describe, expect, test } from '@jest/globals';

import type { CycleData } from './cycle';
import { addDays, dayKey, dayStart } from './cycleMath';
import { mergeWindow, windowedCycle } from './cycleWindow';
import { MedDose } from './meds';

const day = (iso: string) => dayStart(new Date(`${iso}T12:00:00`).getTime());
const size = (copy: object) => JSON.stringify(copy).length;

// Un an de règles notées, des douleurs chaque jour de règles, beaucoup de prises cette semaine.
function year(): CycleData {
  const first = day('2025-12-01');
  const periods = Array.from({ length: 13 }, (_, index) => {
    const start = addDays(first, index * 29);
    return { start, end: index === 12 ? null : addDays(start, 4) };
  });
  const pain: CycleData['pain'] = {};
  for (const period of periods) for (let n = 0; n < 5; n += 1) pain[dayKey(addDays(period.start, n))] = 2;
  const last = periods[12].start;
  const meds: MedDose[] = Array.from({ length: 30 }, (_, index) => ({ med: index % 2 ? 'ibuprofene' : 'paracetamol', at: last + index * 3 * 3600 * 1000 }));
  return { owner: 'me', periods, pain, cycleLength: 29, periodLength: 5, meds, updatedAt: last + 1000 };
}

describe('copie du cycle par push', () => {
  test('une copie qui tient part entière, sans bornes', () => {
    const small = { ...year(), periods: year().periods.slice(-2), pain: {}, meds: [] };
    expect(windowedCycle(small, size, 2100)).toBe(small);
  });

  test('une copie trop grosse garde les dernières règles et tient dans le budget', () => {
    const data = year();
    expect(size(data)).toBeGreaterThan(2100);
    const copy = windowedCycle(data, size, 2100);
    expect(copy).not.toBeNull();
    expect(size(copy as object)).toBeLessThanOrEqual(2100);
    // Les dernières règles (celles qu'elle vient de noter) sont toujours là.
    expect(copy?.periods.at(-1)).toEqual(data.periods.at(-1));
    expect(copy?.since).toBeDefined();
  });

  test('sur l’autre téléphone, la copie partielle complète l’historique et corrige le début', () => {
    const data = year();
    // Lui avait l'ancien début (deux jours plus tard), elle l'a corrigé.
    const stale = { ...data, periods: [...data.periods.slice(0, 12), { start: addDays(data.periods[12].start, 2), end: null }], updatedAt: 1 };
    const copy = windowedCycle(data, size, 2100) as CycleData & { since?: number; medsSince?: number };
    const merged = mergeWindow(stale, copy, copy);
    expect(merged.periods).toEqual(data.periods);
    expect(merged.pain).toEqual(data.pain);
    expect(merged.meds).toEqual(data.meds);
  });

  test('trop de prises de médicaments : les plus anciennes restent celles d’ici', () => {
    const data = year();
    const copy = windowedCycle(data, size, 900) as CycleData & { since?: number; medsSince?: number };
    expect(copy).not.toBeNull();
    expect(copy.medsSince).toBeDefined();
    expect(copy.periods.at(-1)).toEqual(data.periods.at(-1));
    const merged = mergeWindow({ ...data, updatedAt: 1 }, copy, copy);
    expect(merged.meds).toEqual(data.meds);
    expect(merged.periods).toEqual(data.periods);
  });

  test('rien ne tient : null (elle attend la connexion directe)', () => {
    expect(windowedCycle(year(), size, 50)).toBeNull();
  });
});
