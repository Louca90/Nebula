// Tous les réglages de Pear au même endroit. Rien ici n'est secret.
//
// Ce qui touche au protocole ou à la cryptographie (contextes de chiffrement, tailles de clés, format des
// morceaux de fichier) reste dans son module : le changer casserait la compatibilité avec les téléphones
// déjà installés.

const KB = 1024;
const MB = 1024 * KB;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

// --- Serveurs ---

// Fonction Vercel qui réveille le téléphone du destinataire (voir DOCS_SERVEUR.md).
export const WAKE_URL = 'https://pear-drab.vercel.app/api/wake';

// STUN aide chaque téléphone à découvrir son adresse publique. Plusieurs serveurs en cas de panne.
export const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

// Même configuration distante que Pear (mêmes serveurs). Configuration distante signée (voir src/remoteConfig/parse.ts) : elle peut remplacer WAKE_URL et
// ICE_SERVERS sans nouvel APK. Les valeurs ci-dessus restent celles par défaut si elle est injoignable.
export const REMOTE_CONFIG_URL = 'https://raw.githubusercontent.com/Louca90/Pear/main/config/remote-config.json';
// Clé publique Ed25519 de signature ; la clé privée est hors du dépôt (scripts/sign-config.mjs).
export const REMOTE_CONFIG_PUBLIC_KEY = '84740cf7b9d167c8b9878958c4bfc6d2a410104213cc7c043e4098de07770b73';
export const REMOTE_CONFIG_TIMEOUT_MS = 10 * SECOND;
// Nébula : les releases peuvent être signées par la clé ci-dessus (celle de Pear, gardée sur le PC de
// Louca) ou par la clé propre à Nébula, créée pour la 1.1.0 (clé privée hors du dépôt, sauvegardée sur
// son Drive). La configuration distante, elle, reste vérifiée avec la seule clé de Pear.
export const RELEASE_PUBLIC_KEYS = [REMOTE_CONFIG_PUBLIC_KEY, '61b3842e30801e4f4da1f70b640193b94b367339ef6da1bc204e70d7abb0cb0a'] as const;

// Mises à jour : la dernière release du dépôt GitHub de Nébula (voir RELEASE.md).
// Topic FCM des annonces de version (server/api/announce.js).
export const UPDATES_TOPIC = 'updates-nebula';
// Nébula : « En écoute » (Spotify). L'app Spotify du couple (developer.spotify.com, mode développement) :
// son Client ID est public (connexion PKCE, aucun secret). Vide : la fonction est cachée.
export const SPOTIFY_CLIENT_ID = '0e69207164f64714baafef17232045d7';
// Spotify n'accepte plus d'adresse de retour nebula:// : la page docs/spotify (GitHub Pages) renvoie vers l'app.
export const SPOTIFY_REDIRECT_URI = 'https://louca90.github.io/Nebula/spotify/';
export const LATEST_RELEASE_URL = 'https://api.github.com/repos/Louca90/Nebula/releases/latest';
// Les 10 dernières releases, pré-versions comprises (programme testeur).
export const RELEASES_LIST_URL = 'https://api.github.com/repos/Louca90/Nebula/releases?per_page=10';
export const RELEASES_PAGE = 'https://github.com/Louca90/Nebula/releases/tag/';
// Au premier plan, GitHub n'est pas interrogé plus souvent que ça.
export const UPDATE_CHECK_INTERVAL_MS = 5 * MINUTE;
export const UPDATE_CHECK_TIMEOUT_MS = 10 * SECOND;

// --- Connexion entre téléphones ---

// Battement de coeur : sans signe de l'autre téléphone pendant PEER_TIMEOUT_MS, la connexion est morte.
export const HEARTBEAT_MS = 4 * SECOND;
// Conversation : messages lus par pages (à l'ouverture, puis à chaque approche du haut).
export const MESSAGE_PAGE_SIZE = 40;
export const PEER_TIMEOUT_MS = 12 * SECOND;
// Pendant un appel, la perte est détectée plus vite : l'appel n'a que 20 s pour se rétablir.
export const CALL_PEER_TIMEOUT_MS = 8 * SECOND;
// Connexion « disconnected » (ICE) pendant un appel : si elle ne revient pas seule en si peu de temps, on la refait.
export const CALL_ICE_GRACE_MS = 4 * SECOND;
// Laisse à une négociation le temps d'aboutir avant d'en relancer une, même sur un réseau lent.
export const RETRY_MS = 20 * SECOND;
// Au-delà, une offre de connexion ne sert plus à rien : le téléphone qui l'a envoyée a déjà réessayé.
export const SIGNAL_MAX_AGE_MS = 2 * MINUTE;
// Evite d'afficher "hors ligne" pendant une micro-coupure, par exemple en passant du Wi-Fi à la 5G.
export const OFFLINE_DELAY_MS = 1 * SECOND;
// Backpressure : au-delà, on attend que le réseau ait vidé la file avant d'envoyer la suite.
export const MAX_BUFFERED_BYTES = 2 * MB;
export const DRAIN_POLL_MS = 10;

// --- Réveil ---

// Android pénalise les pushs trop fréquents : on réveille un même contact au plus une fois par minute.
export const WAKE_INTERVAL_MS = 1 * MINUTE;
export const WAKE_CHECK_MS = 15 * SECOND;
// Android laisse environ 20 secondes à l'app réveillée par un push.
export const BACKGROUND_MAX_AWAKE_MS = 18 * SECOND;
export const BACKGROUND_QUIET_MS = 4 * SECOND;
// Nébula : réveillée par un push, l'app reste éveillée tant qu'un fichier reçu en direct avance (le
// service de premier plan de sa notification de progression garde le processus), au plus ce temps.
export const BACKGROUND_RECEIVE_MAX_MS = 30 * MINUTE;

// --- Fichiers ---

// Limite d'environ 16 Ko par message DataChannel : on garde de la place pour l'en-tête et le chiffrement.
export const CHUNK_BYTES = 14 * KB;
// Nébula : morceaux de transfert quatre fois plus gros (56 Ko, sous la limite de 64 Ko d'un message
// DataChannel avec l'en-tête et le chiffrement), quand les deux téléphones le savent (champ `wire` de
// l'offre, `chunk` de la demande). Chaque morceau traverse le pont JS ↔ natif : quatre fois moins de
// passages, c'est l'essentiel du gain. CHUNK_BYTES reste l'unité des anciennes versions et du disque.
export const WIRE_CHUNK_BYTES = 4 * CHUNK_BYTES;
export const MAX_FILE_BYTES = 2 * 1024 * MB;
// Contrôle de flux : l'envoyeur ne prend pas plus d'avance que ça sur ce que le receveur a écrit.
// Sans ça, le receveur est débordé : il ne répond plus aux battements de coeur et paraît hors ligne.
export const SEND_WINDOW_CHUNKS = 128;
// Nébula : à partir de cette taille, un transfert (envoi, réception, compression vidéo) lance le service
// de premier plan dès son début, app ouverte : Android refuse souvent de le lancer une fois l'app quittée,
// et le transfert se figeait dès que l'un des deux sortait de l'app.
export const TRANSFER_SERVICE_MIN_BYTES = 2 * MB;
// Nébula : la même avance, comptée en octets (quelle que soit la taille des morceaux), un peu plus grande.
export const SEND_WINDOW_BYTES = 4 * MB;
export const WINDOW_POLL_MS = 10;
// Le disque est sollicité par paquets : un accès par morceau de 14 Ko ralentirait tout le transfert.
export const DISK_BATCH_CHUNKS = 32;
export const PROGRESS_NOTIFY_MS = 500;

// Ce qu'un contact peut nous envoyer sans rien demander. Au-delà, on demande (ou on refuse pour la
// photo de profil et le fond d'écran, qui arrivent sans qu'on les voie passer).
export const AUTO_ACCEPT_BYTES = {
  avatar: 2 * MB,
  wallpaper: 10 * MB,
  image: 25 * MB,
  audio: 25 * MB,
  video: 100 * MB,
  file: 25 * MB,
};
// Fichiers en cours de réception chez un même contact : au-delà, même un petit fichier attend notre accord.
export const PENDING_QUOTA_BYTES = 300 * MB;

// --- Messages ---

export const MAX_TEXT_LENGTH = 2000;
export const MAX_PROFILE_NAME_LENGTH = 40;
// Une réaction reste courte : un emoji peut compter plusieurs caractères, pas plus.
export const MAX_REACTION_LENGTH = 16;
export const MAX_SAVED_ID_LENGTH = 64;
// Double ratchet : messages sautés qu'on accepte de rattraper, et clés gardées pour eux.
export const MAX_SKIP = 1000;
export const MAX_STORED_SKIPPED = 200;

// --- Médias ---

// Débit des vidéos filmées et de l'incrustation du texte : une vidéo retouchée ne regonfle pas.
export const VIDEO_BITRATE = 2_500_000;
// Nébula : une vidéo envoyée est recompressée (HEVC) : petit côté 1080 au plus, 4,5 Mbit/s en 1080p
// (moins pour une vidéo plus petite, ×1,4 à 60 images/s). Une vidéo de la galerie (17 Mbit/s en 1080p,
// 50 en 4K) pèse 3 à 10 fois moins, sans perte visible sur un téléphone. Voir src/chat/videoCompress.ts.
export const VIDEO_SEND_SHORT_SIDE = 1080;
export const VIDEO_SEND_BITRATE = 4_500_000;
export const PROFILE_PHOTO_QUALITY = 0.7;

// --- Notifications ---

export const NOTIFICATION_CHANNEL_ID = 'messages';
export const NOTIFICATION_SMALL_ICON = 'ic_stat_pear';

// --- Journal ---

export const LOG_MAX_LINES = 500;

// --- Stockage : ne jamais changer, sinon les données déjà enregistrées ne sont plus retrouvées ---

export const DB_NAME = 'pear.db';
export const IDENTITY_KEY = 'identity';
export const CONTACTS_KEY = 'contacts';
export const RATCHET_PREFIX = 'ratchet.';
export const LOG_FILE = 'pear-log.txt';
