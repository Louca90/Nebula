import { expect, test } from '@jest/globals';

import { LIGHTS } from './tones';

test('chaque ton donne quatre couleurs, de 0 à 1', () => {
  for (const values of Object.values(LIGHTS)) {
    expect(values).toHaveLength(12);
    expect(values.every((value) => value >= 0 && value <= 1)).toBe(true);
  }
});
