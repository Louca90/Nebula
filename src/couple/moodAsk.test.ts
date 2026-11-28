import { describe, expect, it, jest } from '@jest/globals';

jest.mock('@notifee/react-native', () => ({ __esModule: true, default: {}, AlarmType: {}, AndroidVisibility: {}, RepeatFrequency: {}, TriggerType: {} }));
jest.mock('../i18n', () => ({ t: (key: string) => key }));

import { lastMoodReset } from './moodAsk';

describe('lastMoodReset', () => {
  it('ce matin à 8 h après 8 h, hier à 8 h avant', () => {
    const after = new Date(2026, 10, 28, 9, 30).getTime();
    expect(lastMoodReset(after)).toBe(new Date(2026, 10, 28, 8, 0).getTime());
    const before = new Date(2026, 10, 28, 7, 59).getTime();
    expect(lastMoodReset(before)).toBe(new Date(2026, 10, 27, 8, 0).getTime());
  });
});
