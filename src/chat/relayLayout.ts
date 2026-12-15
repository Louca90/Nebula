// Nébula : découpage d'un fichier dans le relais (sans dépendance : testé seul, relayLayout.test.ts).
//
// Le serveur réserve au plus 25 Mo par dépôt (RELAY_PART_BYTES) et découpe chaque dépôt en morceaux de
// 512 Ko. Un fichier plus gros passe en plusieurs parts de 25 Mo, chacune réservée à part (chacune
// compte parmi les 20 dépôts du jour). Au-delà de RELAY_FILE_MAX_BYTES (12 parts), il reste au direct :
// la base gratuite (1 Go stocké, partagée avec les connexions) ne doit jamais se remplir.
//
// Les morceaux sont numérotés sur tout le fichier : le morceau `index` est le morceau
// `index % PART_CHUNKS` de la part `index / PART_CHUNKS`. Un fichier d'une seule part garde exactement
// les numéros d'avant. Les identifiants des parts sont rangés ensemble, séparés par une espace.

export const RELAY_PART_BYTES = 25 * 1024 * 1024;
// Même taille que le serveur : un dépôt de `size` octets fait ceil(size / RELAY_CHUNK_BYTES) morceaux.
export const RELAY_CHUNK_BYTES = 512 * 1024;
export const RELAY_FILE_MAX_BYTES = 300 * 1024 * 1024;
export const PART_CHUNKS = RELAY_PART_BYTES / RELAY_CHUNK_BYTES;
export const RELAY_ID = /^[A-Za-z0-9_-]{22}$/;

export const relayParts = (fileId: string) => fileId.split(' ').filter(Boolean);
export const chunkCount = (size: number) => Math.ceil(size / RELAY_CHUNK_BYTES);
export const partCount = (size: number) => Math.max(1, Math.ceil(size / RELAY_PART_BYTES));
export const partSize = (size: number, part: number) => Math.min(RELAY_PART_BYTES, size - part * RELAY_PART_BYTES);

export function chunkAt(parts: string[], index: number) {
  return { relay: parts[Math.floor(index / PART_CHUNKS)], local: index % PART_CHUNKS };
}

// Les parts d'une annonce, dans l'ordre (une seule pour un fichier de 25 Mo au plus) ; null si
// l'annonce ne tient pas debout (taille, nombre de parts, identifiants).
export function announcedParts(relay: unknown, parts: unknown, size: unknown): string[] | null {
  if (typeof relay !== 'string' || !RELAY_ID.test(relay)) return null;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0 || size > RELAY_FILE_MAX_BYTES) return null;
  const count = partCount(size);
  if (count === 1) return [relay];
  if (!Array.isArray(parts) || parts.length !== count || parts[0] !== relay) return null;
  if (!parts.every((part) => typeof part === 'string' && RELAY_ID.test(part)) || new Set(parts).size !== count) return null;
  return parts as string[];
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

// Une reprise de téléchargement repart sur une frontière commune aux morceaux du relais et à ceux du
// disque (storeChunk) : le plus petit multiple commun des deux.
export function resumeAlign(storeChunk: number) {
  return (RELAY_CHUNK_BYTES / gcd(RELAY_CHUNK_BYTES, storeChunk)) * storeChunk;
}
