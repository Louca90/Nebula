import { expect, jest, test } from '@jest/globals';

import type { Light } from './arcs';
import { borrowLight, currentLight, dropLight, front, lag, registerLight, registerScroll, setLightPage, shift } from './store';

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

test('une fenêtre ouverte sur une page défilée a sa lumière à la bonne place, et la page retrouve la sienne', () => {
  registerScroll('profile', { get: () => 300, set: () => {} } as never);
  setLightPage('profile');
  expect([front.get(), shift.get(), lag.get()]).toEqual(['profile', 300, 0]);
  const give = borrowLight(light(2));
  // Plus aucune page n'est devant : défiler ne déplace pas la lumière de la fenêtre.
  expect([front.get(), shift.get()]).toEqual(['', 0]);
  give();
  expect([front.get(), shift.get()]).toEqual(['profile', 300]);
  setLightPage('home');
  expect([front.get(), shift.get()]).toEqual(['home', 0]);
});
