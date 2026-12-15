import { describe, expect, it } from '@jest/globals';

import { arcIndex, arcOffsets } from './arc';

describe('arc de réactions', () => {
  it('place les réactions au-dessus du doigt, de gauche à droite', () => {
    const points = arcOffsets(4);
    expect(points.every((point) => point.y < 0)).toBe(true);
    for (let index = 1; index < points.length; index++) expect(points[index].x).toBeGreaterThan(points[index - 1].x);
  });

  it('choisit la réaction sous le doigt, rien ailleurs', () => {
    const points = arcOffsets(4);
    points.forEach((point, index) => expect(arcIndex(point.x + 5, point.y - 5, points)).toBe(index));
    expect(arcIndex(0, 0, points)).toBeNull();
    expect(arcIndex(0, 200, points)).toBeNull();
  });
});
