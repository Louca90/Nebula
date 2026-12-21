import { describe, expect, it } from '@jest/globals';

import { isFreshThumbCall, shouldCallThumb, THUMB_CALL_EVERY_MS, THUMB_CALL_FRESH_MS } from './thumbCall';

describe('appel du pouce', () => {
  it("n'appelle pas plus d'une fois par minute", () => {
    const now = 10_000_000;
    expect(shouldCallThumb(now)).toBe(true);
    expect(shouldCallThumb(now + 1000)).toBe(false);
    expect(shouldCallThumb(now + THUMB_CALL_EVERY_MS)).toBe(true);
  });
  it('ignore un appel trop vieux', () => {
    const now = 50_000_000;
    expect(isFreshThumbCall(now - 1000, now)).toBe(true);
    expect(isFreshThumbCall(now - THUMB_CALL_FRESH_MS, now)).toBe(false);
  });
});
