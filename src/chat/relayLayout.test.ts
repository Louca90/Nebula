import { describe, expect, it } from '@jest/globals';

import { announcedParts, chunkAt, chunkCount, PART_CHUNKS, partCount, partSize, RELAY_CHUNK_BYTES, RELAY_FILE_MAX_BYTES, RELAY_PART_BYTES, relayParts, resumeAlign } from './relayLayout';

const MB = 1024 * 1024;
const id = (n: number) => `${'a'.repeat(20)}${String(n).padStart(2, '0')}`;

describe('relayLayout', () => {
  it('une part de 25 Mo fait 50 morceaux de 512 Ko, comme le serveur', () => {
    expect(PART_CHUNKS).toBe(50);
    expect(chunkCount(RELAY_PART_BYTES)).toBe(50);
    expect(Number.isInteger(RELAY_PART_BYTES / RELAY_CHUNK_BYTES)).toBe(true);
  });

  it('compte les parts', () => {
    expect(partCount(1)).toBe(1);
    expect(partCount(25 * MB)).toBe(1);
    expect(partCount(25 * MB + 1)).toBe(2);
    expect(partCount(45 * MB)).toBe(2);
    expect(partCount(RELAY_FILE_MAX_BYTES)).toBe(12);
  });

  it('la dernière part a le reste', () => {
    expect(partSize(45 * MB, 0)).toBe(25 * MB);
    expect(partSize(45 * MB, 1)).toBe(20 * MB);
    expect(partSize(10 * MB, 0)).toBe(10 * MB);
  });

  it('un fichier d’une part garde les numéros d’avant', () => {
    expect(chunkAt([id(1)], 0)).toEqual({ relay: id(1), local: 0 });
    expect(chunkAt([id(1)], 49)).toEqual({ relay: id(1), local: 49 });
  });

  it('les morceaux suivants passent dans la part suivante', () => {
    const parts = [id(1), id(2), id(3)];
    expect(chunkAt(parts, 50)).toEqual({ relay: id(2), local: 0 });
    expect(chunkAt(parts, 99)).toEqual({ relay: id(2), local: 49 });
    expect(chunkAt(parts, 100)).toEqual({ relay: id(3), local: 0 });
    // Chaque morceau d'un fichier de 45 Mo tombe dans une part qui existe, à un numéro qu'elle a.
    const size = 45 * MB;
    for (let index = 0; index < chunkCount(size); index += 1) {
      const { relay, local } = chunkAt(parts.slice(0, 2), index);
      const part = parts.indexOf(relay);
      expect(part).toBeGreaterThanOrEqual(0);
      expect(local).toBeLessThan(chunkCount(partSize(size, part)));
    }
  });

  it('range et relit les identifiants des parts', () => {
    expect(relayParts(id(1))).toEqual([id(1)]);
    expect(relayParts([id(1), id(2)].join(' '))).toEqual([id(1), id(2)]);
  });

  it('accepte une annonce cohérente', () => {
    expect(announcedParts(id(1), undefined, 10 * MB)).toEqual([id(1)]);
    expect(announcedParts(id(1), [id(1), id(2)], 45 * MB)).toEqual([id(1), id(2)]);
  });

  it('refuse une annonce incohérente', () => {
    expect(announcedParts('court', undefined, 10 * MB)).toBeNull();
    expect(announcedParts(id(1), undefined, 0)).toBeNull();
    expect(announcedParts(id(1), undefined, 1.5)).toBeNull();
    expect(announcedParts(id(1), undefined, 45 * MB)).toBeNull();
    expect(announcedParts(id(1), [id(1)], 45 * MB)).toBeNull();
    expect(announcedParts(id(1), [id(2), id(1)], 45 * MB)).toBeNull();
    expect(announcedParts(id(1), [id(1), id(1)], 45 * MB)).toBeNull();
    expect(announcedParts(id(1), [id(1), 'x'], 45 * MB)).toBeNull();
    expect(announcedParts(id(1), [id(1), id(2), id(3)], 45 * MB)).toBeNull();
    expect(announcedParts(id(1), Array.from({ length: 13 }, (_, n) => id(n + 1)), RELAY_FILE_MAX_BYTES + 1)).toBeNull();
  });

  it('reprend sur une frontière commune au relais et au disque', () => {
    const store = 56 * 1024;
    const align = resumeAlign(store);
    expect(align % RELAY_CHUNK_BYTES).toBe(0);
    expect(align % store).toBe(0);
    expect(align).toBe(3.5 * MB);
  });
});
