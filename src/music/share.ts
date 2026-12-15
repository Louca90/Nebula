import type { Track } from './spotify';

// Nébula, planche 11 : un morceau qui part dans la conversation, en simple texte (rien ne change entre les
// deux téléphones) que la bulle reconnaît et montre en carte : pochette, titre, artiste.
//   like  : « lui dire que tu aimes » son morceau ;
//   share : « lui envoyer ton morceau du moment ».
// Sans la carte (notification, ancienne version), le texte reste lisible : « ❤️ 🎵 Titre — Artiste » et le lien.
export type MusicShare = { like: boolean; title: string; artist: string; url: string | null; art: string | null };

const LIKE = '❤️ ';
const NOTE = '🎵 ';
const SEP = ' — ';
const SPOTIFY = /^https:\/\/open\.spotify\.com\/[A-Za-z0-9/_?=&.-]+$/;
const ART = /^https:\/\/[a-z0-9.-]+\.(scdn\.co|spotifycdn\.com)\/[A-Za-z0-9/_?=&.-]+$/;

export function musicText(track: Pick<Track, 'title' | 'artist' | 'url' | 'art'>, like: boolean) {
  const lines = [`${like ? LIKE : ''}${NOTE}${track.title.replaceAll('\n', ' ')}${SEP}${track.artist.replaceAll('\n', ' ')}`];
  if (track.url && SPOTIFY.test(track.url)) lines.push(track.url);
  if (track.art && ART.test(track.art)) lines.push(track.art);
  return lines.join('\n');
}

export function parseMusicText(text: string): MusicShare | null {
  const [head, ...rest] = text.split('\n');
  if (rest.length > 2 || !head) return null;
  const like = head.startsWith(LIKE + NOTE);
  if (!like && !head.startsWith(NOTE)) return null;
  const body = head.slice((like ? LIKE : '').length + NOTE.length);
  const cut = body.lastIndexOf(SEP);
  if (cut <= 0) return null;
  const url = rest.find((line) => SPOTIFY.test(line)) ?? null;
  const art = rest.find((line) => ART.test(line)) ?? null;
  if (rest.some((line) => line !== url && line !== art)) return null;
  return { like, title: body.slice(0, cut), artist: body.slice(cut + SEP.length), url, art };
}
