import { expect, jest, test } from '@jest/globals';
import { base64url } from './spotify';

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
