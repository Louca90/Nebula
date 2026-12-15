import { expect, test } from '@jest/globals';
import { musicText, parseMusicText } from './share';

const track = { title: 'Elles ont trop joué', artist: "Jok'air", url: 'https://open.spotify.com/track/abc123', art: 'https://i.scdn.co/image/ab67' };

test('un morceau aimé fait l’aller-retour', () => {
  const text = musicText(track, true);
  expect(text.startsWith('❤️ 🎵 Elles ont trop joué — Jok')).toBe(true);
  expect(parseMusicText(text)).toEqual({ like: true, ...track });
});

test('un morceau partagé, sans lien ni pochette', () => {
  expect(parseMusicText(musicText({ ...track, url: null, art: null }, false))).toEqual({ like: false, title: track.title, artist: track.artist, url: null, art: null });
});

test('un titre avec un tiret garde l’artiste après le dernier', () => {
  expect(parseMusicText('🎵 A — B — C')).toMatchObject({ title: 'A — B', artist: 'C' });
});

test('le texte ordinaire n’est pas une carte', () => {
  expect(parseMusicText('Salut')).toBeNull();
  expect(parseMusicText('🎵 sans artiste')).toBeNull();
  expect(parseMusicText('🎵 A — B\nhttps://evil.example/x')).toBeNull();
  expect(parseMusicText('🎵 A — B\nautre ligne')).toBeNull();
});
