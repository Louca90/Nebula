import { describe, expect, it } from '@jest/globals';

import { railHeight, railStop } from './rail';

describe('rail de durée', () => {
  it('annule tant que le doigt reste sur le bouton', () => {
    expect(railStop(0, 3)).toBeNull();
    expect(railStop(20, 3)).toBeNull();
    expect(railStop(-40, 3)).toBeNull();
  });

  it('choisit le cran le plus proche', () => {
    for (let index = 0; index < 3; index++) expect(railStop(railHeight(index), 3)).toBe(index);
    expect(railStop(40, 3)).toBe(0);
    expect(railStop(1000, 3)).toBe(2);
  });
});
