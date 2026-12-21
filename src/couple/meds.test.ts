import { describe, expect, it } from '@jest/globals';

import { MED_SHOWN_MS, recentDoses } from './meds';

describe('recentDoses', () => {
  const now = Date.UTC(2026, 11, 21, 12);
  it('garde une prise récente avec son délai', () => {
    const doses = recentDoses([{ med: 'paracetamol', at: now - 3600 * 1000 }], now);
    expect(doses).toEqual([{ med: 'paracetamol', at: now - 3600 * 1000, next: now + 3 * 3600 * 1000 }]);
  });
  it("fait disparaître une prise de plus de 12 h", () => {
    expect(recentDoses([{ med: 'ibuprofene', at: now - MED_SHOWN_MS - 1 }], now)).toEqual([]);
    expect(recentDoses([{ med: 'spasfon', at: now - 3 * 24 * 3600 * 1000 }], now)).toEqual([]);
  });
  it('ignore une prise datée dans le futur (horloge décalée)', () => {
    expect(recentDoses([{ med: 'paracetamol', at: now + 3600 * 1000 }], now)).toEqual([]);
  });
});
