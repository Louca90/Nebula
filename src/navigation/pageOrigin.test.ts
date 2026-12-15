import { describe, expect, it } from '@jest/globals';

import { originFrame, setPageOrigin, takePageOrigin } from './pageOrigin';

describe('origine des pages', () => {
  it('ne garde l\'origine que pour la page ouverte dans la foulée', () => {
    setPageOrigin({ x: 0, y: 100, width: 300, height: 60 });
    expect(takePageOrigin()).toEqual({ x: 0, y: 100, width: 300, height: 60 });
    expect(takePageOrigin()).toBeNull();
    setPageOrigin({ x: 0, y: 0, width: 10, height: 10 });
    expect(takePageOrigin(Date.now() + 5000)).toBeNull();
  });

  it('part de la ligne et finit en plein écran', () => {
    const screen = { width: 400, height: 800 };
    const origin = { x: 20, y: 600, width: 360, height: 60 };
    const closed = originFrame(origin, screen, 0);
    expect(closed.scale).toBeCloseTo(0.9);
    expect(closed.dy).toBeCloseTo(230);
    expect(closed.radius).toBe(32);
    expect(originFrame(origin, screen, 1)).toEqual({ scale: 1, dx: 0, dy: 0, radius: 0 });
  });
});
