import { Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { sha256 } from '@noble/hashes/sha2';
import { randombytes_buf } from 'react-native-libsodium';

import { SPOTIFY_CLIENT_ID, SPOTIFY_REDIRECT_URI } from '../config';
import { log } from '../log';
import { readJson, useCoupleVersion, writeJson } from '../couple/store';

// Nébula, « En écoute » : chacun connecte son propre compte Spotify (connexion PKCE, sans secret). Le
// téléphone lit lui-même ce que son propriétaire écoute et l'envoie chiffré à l'autre (événement
// « music », voir couple/shared.ts). Quand l'autre ouvre Nébula, il demande (« music-ask ») : ce
// téléphone se réveille en arrière-plan, relit Spotify et répond. Les jetons restent dans le coffre du
// téléphone ; ni le serveur ni l'autre téléphone ne les voient.

const SCOPES = 'user-read-currently-playing user-read-recently-played';
const TOKENS_KEY = 'spotify_tokens';
const PENDING_KEY = 'spotify_pending';
const MUSIC_KEY = 'couple.music';
const CONNECTED_KEY = 'spotify.connected';

export type Track = {
  title: string;
  artist: string;
  // Pochette (la plus petite d'au moins 300 px, assez nette pour la carte de lecture) et lien vers le morceau.
  art: string | null;
  url: string | null;
  // En train de jouer, ou dernier morceau écouté.
  playing: boolean;
  // Quand c'était vrai : maintenant pour un morceau en cours, l'heure d'écoute sinon.
  at: number;
  // Où en était le morceau à ce moment-là, et sa durée (ms). Absents : un téléphone pas encore à jour, ou un
  // morceau déjà fini.
  position?: number;
  length?: number;
};
// history : ses derniers morceaux, gardés seulement sur ce téléphone (la pile de pochettes, planche 11).
export type Music = { mine: Track | null; theirs: Track | null; history?: Track[] };

export const HISTORY_MAX = 5;
export const sameTrack = (a: Track, b: Track) => a.title === b.title && a.artist === b.artist;

// Le morceau reçu passe en haut de la pile ; s'il y était déjà plus bas, il remonte (pas de doublon).
export function pushHistory(history: Track[] | undefined, track: Track, max = HISTORY_MAX): Track[] {
  return [track, ...(history ?? []).filter((old) => !sameTrack(old, track))].slice(0, max);
}

type Tokens = { access: string; refresh: string; expires: number };

export const spotifyAvailable = () => SPOTIFY_CLIENT_ID.length > 0;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// base64url sans remplissage (ce que demandent PKCE et l'état de connexion).
export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += ALPHABET[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += ALPHABET[n & 63];
  }
  return out;
}

async function readTokens(): Promise<Tokens | null> {
  try {
    const raw = await SecureStore.getItemAsync(TOKENS_KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

export async function isSpotifyConnected() {
  return (await readTokens()) !== null;
}

// Pour l'affichage (relu sans attendre le coffre) : connecté sur ce téléphone.
export function useSpotifyConnected() {
  useCoupleVersion();
  return readJson<boolean>(CONNECTED_KEY, false);
}

// Ouvre la page de connexion de Spotify ; le retour arrive par nebula://spotify (voir handleSpotifyRedirect).
export async function connectSpotify() {
  const verifier = base64url(randombytes_buf(48));
  const state = base64url(randombytes_buf(16));
  await SecureStore.setItemAsync(PENDING_KEY, JSON.stringify({ verifier, state }));
  const challenge = base64url(sha256(new TextEncoder().encode(verifier)));
  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: SPOTIFY_REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: SCOPES,
  });
  await Linking.openURL(`https://accounts.spotify.com/authorize?${params.toString()}`);
}

async function requestTokens(body: Record<string, string>): Promise<Tokens | null> {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...body }).toString(),
  });
  if (!response.ok) {
    log.warn('spotify', `jeton refusé ${response.status}`);
    return null;
  }
  const json = (await response.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!json.access_token) return null;
  const previous = await readTokens();
  const tokens = { access: json.access_token, refresh: json.refresh_token ?? previous?.refresh ?? '', expires: Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000 };
  await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens));
  return tokens;
}

// nebula://spotify?code=…&state=… : rend true si le compte est connecté.
export async function handleSpotifyRedirect(url: string): Promise<boolean> {
  const query = new URLSearchParams(url.split('?')[1] ?? '');
  const raw = await SecureStore.getItemAsync(PENDING_KEY);
  await SecureStore.deleteItemAsync(PENDING_KEY);
  const pending = raw ? (JSON.parse(raw) as { verifier: string; state: string }) : null;
  const code = query.get('code');
  if (!pending || !code || query.get('state') !== pending.state) return false;
  const tokens = await requestTokens({ grant_type: 'authorization_code', code, redirect_uri: SPOTIFY_REDIRECT_URI, code_verifier: pending.verifier });
  if (tokens) writeJson(CONNECTED_KEY, true);
  return tokens !== null;
}

export async function disconnectSpotify() {
  await SecureStore.deleteItemAsync(TOKENS_KEY);
  writeJson(CONNECTED_KEY, false);
  writeJson(MUSIC_KEY, { ...getMusic(), mine: null });
}

async function accessToken(): Promise<string | null> {
  const tokens = await readTokens();
  if (!tokens) return null;
  if (Date.now() < tokens.expires) return tokens.access;
  if (!tokens.refresh) return null;
  return (await requestTokens({ grant_type: 'refresh_token', refresh_token: tokens.refresh }))?.access ?? null;
}

type SpotifyTrack = { name?: string; duration_ms?: number; artists?: { name?: string }[]; album?: { images?: { url: string; width?: number }[] }; external_urls?: { spotify?: string } };

function toTrack(item: SpotifyTrack | undefined, playing: boolean, at: number, position?: number | null): Track | null {
  if (!item?.name) return null;
  const images = [...(item.album?.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const art = images.find((image) => (image.width ?? 0) >= 300)?.url ?? images[images.length - 1]?.url ?? null;
  return {
    title: item.name.slice(0, 120),
    artist: (item.artists ?? []).map((artist) => artist.name).filter(Boolean).join(', ').slice(0, 120),
    art,
    url: item.external_urls?.spotify ?? null,
    playing,
    at,
    ...timing(position, item.duration_ms),
  };
}

const MAX_LENGTH_MS = 24 * 3600 * 1000;
// L'avancée et la durée, seulement si les deux sont là et se tiennent.
function timing(position: unknown, length: unknown): { position: number; length: number } | null {
  if (!Number.isSafeInteger(position) || !Number.isSafeInteger(length)) return null;
  const [at, total] = [position as number, length as number];
  return total > 0 && total <= MAX_LENGTH_MS && at >= 0 ? { position: Math.min(at, total), length: total } : null;
}

// Où en est le morceau maintenant : là où il en était, plus le temps passé depuis.
export function trackPosition(track: Track, now: number): number | null {
  if (track.position === undefined || track.length === undefined) return null;
  return Math.min(track.length, track.position + (track.playing ? Math.max(0, now - track.at) : 0));
}

// Ce que j'écoute (ou mon dernier morceau), relu chez Spotify et gardé. null si non connecté ou rien.
export async function refreshMyMusic(): Promise<Track | null> {
  if (!spotifyAvailable()) return null;
  try {
    const token = await accessToken();
    if (!token) return null;
    const headers = { Authorization: `Bearer ${token}` };
    let track: Track | null = null;
    const current = await fetch('https://api.spotify.com/v1/me/player/currently-playing', { headers });
    if (current.status === 200) {
      const json = (await current.json()) as { is_playing?: boolean; progress_ms?: number | null; item?: SpotifyTrack; currently_playing_type?: string };
      if (json.currently_playing_type === 'track' || json.item) track = toTrack(json.item, json.is_playing === true, Date.now(), json.progress_ms);
    } else if (current.status !== 204) log.warn('spotify', `en cours ${current.status}`);
    if (!track || !track.playing) {
      const recent = await fetch('https://api.spotify.com/v1/me/player/recently-played?limit=1', { headers });
      if (recent.ok) {
        const json = (await recent.json()) as { items?: { track?: SpotifyTrack; played_at?: string }[] };
        const last = json.items?.[0];
        const playedAt = last?.played_at ? Date.parse(last.played_at) : 0;
        // Le morceau en pause garde la priorité s'il est plus récent que le dernier écouté.
        if (last && (!track || playedAt > track.at)) track = toTrack(last.track, false, playedAt || Date.now()) ?? track;
      } else log.warn('spotify', `récents ${recent.status}`);
    }
    if (track) writeJson(MUSIC_KEY, { ...getMusic(), mine: track });
    return track;
  } catch (e) {
    log.warn('spotify', e);
    return null;
  }
}

export function getMusic(): Music {
  return readJson<Music>(MUSIC_KEY, { mine: null, theirs: null });
}

export function useMusic(): Music {
  useCoupleVersion();
  return getMusic();
}

function isTrack(value: unknown): value is Track {
  const track = value as Track;
  return !!track && typeof track.title === 'string' && typeof track.artist === 'string' && typeof track.playing === 'boolean' && Number.isSafeInteger(track.at);
}

// Sa musique, reçue de l'autre téléphone : la plus récente gagne.
export function receiveMusic(value: unknown) {
  if (!isTrack(value)) return;
  const music = getMusic();
  if (music.theirs && music.theirs.at > value.at && music.theirs.playing === value.playing) return;
  const safe = (url: unknown) => (typeof url === 'string' && /^https:\/\/[a-z0-9.-]+\.(scdn\.co|spotify\.com|spotifycdn\.com)\//i.test(url) ? url : null);
  const theirs: Track = { title: value.title.slice(0, 120), artist: value.artist.slice(0, 120), art: safe(value.art), url: safe(value.url), playing: value.playing, at: Math.min(value.at, Date.now()), ...timing(value.position, value.length) };
  writeJson(MUSIC_KEY, { ...music, theirs, history: pushHistory(music.history, theirs) });
}

// En train d'écouter : un morceau qui joue, relu il y a moins de 10 minutes (au-delà, l'info a vieilli).
export const LIVE_TRACK_MS = 10 * 60_000;
export const isListeningNow = (track: Track | null, now: number) => !!track && track.playing && now - track.at < LIVE_TRACK_MS;
