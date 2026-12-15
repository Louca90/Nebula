import { expect, test } from '@jest/globals';
import { boundsOf, threadLine, threadMiddle } from './thread';

test('le fil part de l’un et arrive à l’autre', () => {
  const line = threadLine([2, 48], [5, 45], 10);
  expect(line).toHaveLength(11);
  expect(line[0]).toEqual([2, 48]);
  expect(line[10][0]).toBeCloseTo(5);
  expect(line[10][1]).toBeCloseTo(45);
});

test('il pend sur le côté au lieu d’être droit', () => {
  const [x, y] = threadMiddle([0, 0], [10, 0]);
  expect(x).toBeCloseTo(5);
  expect(y).toBeLessThan(0);
});

test('les bornes contiennent les deux points', () => {
  expect(boundsOf([5, 45], [2, 48])).toEqual([2, 45, 5, 48]);
});
