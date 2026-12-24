import { describe, expect, it } from '@jest/globals';

import { MOODS } from './mood';
import { clampCenter, WHEEL_RADIUS, wheelCenter, wheelIndex, wheelOffset } from './moodWheel';

describe('roue des humeurs', () => {
  it('range la première case en haut, puis dans le sens des aiguilles', () => {
    const top = wheelOffset(0, 4);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-WHEEL_RADIUS);
    const right = wheelOffset(1, 4);
    expect(right.x).toBeCloseTo(WHEEL_RADIUS);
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

  it('ne choisit rien loin de la roue', () => {
    expect(wheelIndex(0, -200, 9)).toBeNull();
  });

  // Le bouton d'humeur est en haut à droite : aucune icône ne sort de l'écran ni ne passe dessous, et le doigt
  // ne choisit rien tant qu'il n'a pas bougé.
  it.each([320, 360, 411, 480])('reste entière et à portée depuis le coin, écran de %i', (width) => {
    const finger = { x: width - 44, y: 72 };
    const center = wheelCenter(finger.x, finger.y, width, 800);
    expect(wheelIndex(finger.x - center.x, finger.y - center.y, MOODS.length)).toBeNull();
    MOODS.forEach((_, index) => {
      const { x, y } = wheelOffset(index, MOODS.length);
      expect(center.x + x - 26).toBeGreaterThan(0);
      expect(center.x + x + 26).toBeLessThan(width);
      expect(center.y + y - 26).toBeGreaterThan(30);
      expect(Math.hypot(center.x + x - finger.x, center.y + y - finger.y)).toBeGreaterThan(50);
    });
  });

  it("garde la roue dans l'écran", () => {
    expect(clampCenter(10, 400)).toBe(148);
    expect(clampCenter(390, 400)).toBe(252);
    expect(clampCenter(200, 400)).toBe(200);
    expect(clampCenter(50, 200)).toBe(100);
  });
});
