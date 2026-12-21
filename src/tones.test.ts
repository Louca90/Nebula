import { expect, test } from '@jest/globals';

import { toneRgb } from './tones';

test('chaque ton donne cinq couleurs, de 0 à 1', () => {
  for (const values of Object.values(toneRgb)) {
    expect(values).toHaveLength(15);
    expect(values.every((value) => value >= 0 && value <= 1)).toBe(true);
  }
});
