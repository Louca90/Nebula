import { expect, jest, test } from '@jest/globals';
import { base64url, pushHistory, type Track } from './spotify';

jest.mock('expo-secure-store', () => ({}));
jest.mock('react-native-libsodium', () => ({ randombytes_buf: () => new Uint8Array(0) }));
jest.mock('../couple/store', () => ({ readJson: (_: string, fallback: unknown) => fallback, writeJson: () => undefined, useCoupleVersion: () => 0 }));

test('base64url sans remplissage', () => {
  expect(base64url(new Uint8Array([]))).toBe('');
  expect(base64url(new Uint8Array([0xfb]))).toBe('-w');
  expect(base64url(new Uint8Array([0xfb, 0xff]))).toBe('-_8');
  expect(base64url(new Uint8Array([0xfb, 0xff, 0xbf]))).toBe('-_-_');
  expect(base64url(new TextEncoder().encode('hello world'))).toBe('aGVsbG8gd29ybGQ');
});

const track = (title: string, at = 0): Track => ({ title, artist: 'A', art: null, url: null, playing: false, at });

test('pile de pochettes : le dernier en haut, sans doublon, cinq au plus', () => {
  expect(pushHistory(undefined, track('a')).map((x) => x.title)).toEqual(['a']);
  let pile = ['a', 'b', 'c', 'd', 'e'].reduce<Track[]>((acc, name) => pushHistory(acc, track(name)), []);
  expect(pile.map((x) => x.title)).toEqual(['e', 'd', 'c', 'b', 'a']);
  pile = pushHistory(pile, track('c', 9));
  expect(pile.map((x) => x.title)).toEqual(['c', 'e', 'd', 'b', 'a']);
  expect(pile[0].at).toBe(9);
  expect(pushHistory(pile, track('f')).map((x) => x.title)).toEqual(['f', 'c', 'e', 'd', 'b']);
});
