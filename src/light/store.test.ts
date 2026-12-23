import { expect, jest, test } from '@jest/globals';

import type { Light } from './arcs';
import { currentLight, dropLight, registerLight, setLightPage } from './store';

jest.mock('react-native-reanimated', () => ({
  makeMutable: (value: unknown) => ({ get: () => value, set: (next: unknown) => (value = next) }),
  withTiming: (value: unknown) => value,
  ReduceMotion: { System: 0 },
}));

const light = (y: number): Light => ({ arc: [0.5, y, -90, 0.42, 0.5, 0.045, 0.85, 0.95] });

test('une page remontée garde sa lumière quand l’ancienne part après elle', () => {
  const before = light(1);
  const after = light(2);
  setLightPage('home');
  registerLight('home', before);
  registerLight('home', after);
  dropLight('home', before);
  expect(currentLight()).toBe(after);
  dropLight('home', after);
  expect(currentLight()).toBeNull();
});
