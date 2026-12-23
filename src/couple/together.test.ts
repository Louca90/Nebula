import { expect, jest, test } from '@jest/globals';

import { daysTogether } from './together';

jest.mock('../chat/database', () => ({ firstTraceOf: () => null, getSetting: () => null, setSetting: () => {} }));

const at = (text: string) => new Date(text).getTime();

test('le jour même, zéro jour et un an devant', () => {
  expect(daysTogether(at('2026-05-22T10:00:00'), at('2026-05-22T23:00:00'))).toEqual({ days: 0, year: 1, left: 365 });
});

test('les jours comptent au calendrier, pas à l’heure', () => {
  expect(daysTogether(at('2026-05-22T23:50:00'), at('2026-05-23T00:10:00')).days).toBe(1);
});

test('214 jours : 151 avant de fermer l’anneau', () => {
  expect(daysTogether(at('2026-05-22T10:00:00'), at('2026-12-22T09:00:00'))).toEqual({ days: 214, year: 1, left: 151 });
});

test('après un an, l’anneau repart', () => {
  const later = daysTogether(at('2025-01-01T12:00:00'), at('2026-01-11T12:00:00'));
  expect(later.year).toBe(2);
  expect(later.left).toBe(355);
});
