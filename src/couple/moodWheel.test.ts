import { describe, expect, it } from '@jest/globals';

import { clampCenter, wheelIndex, wheelOffset } from './moodWheel';

describe('roue des humeurs', () => {
  it('range la première case en haut, puis dans le sens des aiguilles', () => {
    const top = wheelOffset(0, 4);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-96);
    const right = wheelOffset(1, 4);
    expect(right.x).toBeCloseTo(96);
    expect(right.y).toBeCloseTo(0);
  });

  it("choisit la case la plus proche de l'angle du doigt", () => {
    expect(wheelIndex(0, -80, 9)).toBe(0);
    for (let index = 0; index < 9; index++) {
      const { x, y } = wheelOffset(index, 9, 70);
      expect(wheelIndex(x, y, 9)).toBe(index);
    }
    // Juste à gauche du haut : encore la première case, pas la dernière.
    expect(wheelIndex(-5, -80, 9)).toBe(0);
  });

  it('ne choisit rien au centre', () => {
    expect(wheelIndex(10, 10, 9)).toBeNull();
    expect(wheelIndex(0, 0, 9)).toBeNull();
  });

  it("garde la roue dans l'écran", () => {
    expect(clampCenter(10, 400)).toBe(130);
    expect(clampCenter(390, 400)).toBe(270);
    expect(clampCenter(200, 400)).toBe(200);
    expect(clampCenter(50, 200)).toBe(100);
  });
});
