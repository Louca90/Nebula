import { expect, jest, test } from '@jest/globals';

import { daysTogether } from './together';

jest.mock('../chat/database', () => ({ firstTraceOf: () => null, getSetting: () => null, setSetting: () => {} }));

const at = (text: string) => new Date(text).getTime();

test('le jour même : zéro jour', () => {
  expect(daysTogether(at('2026-05-22T10:00:00'), at('2026-05-22T23:00:00'))).toBe(0);
});

test('les jours comptent au calendrier, pas à l’heure', () => {
  expect(daysTogether(at('2026-05-22T23:50:00'), at('2026-05-23T00:10:00'))).toBe(1);
});

test('plusieurs mois, et au-delà d’un an', () => {
  expect(daysTogether(at('2026-05-22T10:00:00'), at('2026-12-22T09:00:00'))).toBe(214);
  expect(daysTogether(at('2025-01-01T12:00:00'), at('2026-01-11T12:00:00'))).toBe(375);
});

test('une horloge qui recule ne donne jamais un nombre négatif', () => {
  expect(daysTogether(at('2026-05-22T10:00:00'), at('2026-05-20T10:00:00'))).toBe(0);
});
