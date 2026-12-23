import { describe, expect, it } from '@jest/globals';

import { parseThumb, ThumbSync } from './thumbSync';

const down = (at: number, gap: number | null = null) => ({ down: true, at, gap });
const up = (at: number) => ({ down: false, at, gap: null });

describe('annonces du pouce', () => {
  it('écarte un doublon et une annonce dépassée', () => {
    const sync = new ThumbSync();
    expect(sync.receive(down(1000), 1050)).toBe(true);
    expect(sync.receive(down(1000), 1300)).toBe(false);
    expect(sync.receive(up(2000), 2050)).toBe(true);
    expect(sync.receive(down(1500), 2400)).toBe(false);
  });

  it('repart si l’horloge de l’autre a été reculée', () => {
    const sync = new ThumbSync();
    sync.receive(down(10_000_000), 10_000_000);
    expect(sync.receive(down(5_000_000), 10_001_000)).toBe(true);
  });

  it('accepte une ancienne version, sans heure', () => {
    const sync = new ThumbSync();
    expect(sync.receive(parseThumb({ state: 'down' }), 5)).toBe(true);
    expect(sync.receive(parseThumb({ state: 'stop', at: 'x', gap: NaN }), 6)).toBe(true);
    expect(sync.sharedNow(100)).toBe(100);
  });
});

it('les deux téléphones battent ensemble malgré 3,2 s de décalage', () => {
  const ahead = 3200;
  const a = new ThumbSync();
  const b = new ThumbSync();
  // Trajets de 60 ms, un en retard : seul le plus rapide compte.
  b.receive(down(1000), 1000 + ahead + 400);
  b.receive(down(2000), 2000 + ahead + 60);
  a.receive(down(3000 + ahead, b.gap()), 3060);
  b.receive(down(4000, a.gap()), 4000 + ahead + 60);
  expect(a.sharedNow(5000)).toBeCloseTo(b.sharedNow(5000 + ahead), 5);
  expect(a.untilBeat(5000, 900)).toBeCloseTo(b.untilBeat(5000 + ahead, 900), 5);
});
