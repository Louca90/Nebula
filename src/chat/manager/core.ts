import { ThumbSync } from '../../couple/thumbSync';
import { Identity } from '../../crypto/pairing';

import { IncomingFile, Link, PRESENCE_MS } from './types';
import { SessionTracker } from '../grouping';
import { SentOnce } from '../sentOnce';

// L'état partagé par les modules du manager. Seule la façade (index.ts) est utilisée par les écrans.
// Une image à 60 Hz.
const NOTIFY_FRAME_MS = 16;

export class ChatCore {
  identity: Identity | null = null;
  links = new Map<string, Link>();
  names = new Map<string, string>();
  lastWake = new Map<string, number>();
  // Calculés une fois par contact : secret partagé (hors connexion) et clés des pushs.
  secrets = new Map<string, Uint8Array>();
  pushKeys = new Map<string, { tag: string; key: Uint8Array }>();
  // Messages et événements déjà partis par push : on ne les renvoie pas tant que l'app tourne. Ils
  // repartiront en direct à la prochaine connexion (l'autre téléphone ignore les doublons).
  pushed = new Set<string>();
  // Messages et événements déjà partis dans la connexion directe en cours (renvoyés à la suivante).
  sentOnce = new SentOnce();
  // Fichiers en cours d'envoi ou de réception par le relais.
  relaying = new Set<string>();
  // Relais refusé (quota du jour, budget, serveur injoignable) : jusqu'à quand les fichiers passent en
  // direct. Et, par fichier, l'heure du prochain essai après un dépôt ou un téléchargement interrompu.
  relayPausedUntil = 0;
  relayRetryAt = new Map<string, number>();
  // « Réessayer » : conversations dont un nouvel essai a été demandé à la main, et heures des essais
  // demandés ainsi qui sont vraiment partis (plafond par heure, src/chat/pending.ts).
  retryRequested = new Set<string>();
  manualRetries = new Map<string, number[]>();
  // Travail lancé par un push (texte à récupérer dans le relais) : le réveil l'attend avant de rendre la main.
  background = new Set<Promise<unknown>>();
  // Dernière proposition de session v2 à chaque contact.
  rekeyAttempts = new Map<string, number>();
  // Jusqu'à quand garder la connexion avec chaque contact (envoi, réception récente).
  keepUntil = new Map<string, number>();
  // Dernière lecture du token publié par chaque contact.
  tokenFetches = new Map<string, number>();
  // Accusés de réception à renvoyer par push, par contact.
  pushAcks = new Map<string, { ids: Set<string>; events: Set<string>; force: boolean }>();
  // Un envoi d'accusés est déjà prévu : les nouveaux s'y ajoutent.
  pushAckScheduled = false;
  pushAckFlush: Promise<void> = Promise.resolve();
  // Contacts dont l'accusé d'un envoi direct sera vérifié, et l'heure du dernier contrôle prévu (wake.ts,
  // checkDirectAck).
  ackChecks = new Map<string, number>();
  // Heure à laquelle chaque événement est parti dans la connexion directe : son accusé doit suivre.
  directSentAt = new Map<string, number>();
  // Le push préparé de chaque événement, gardé tel quel pour les nouveaux essais : chaque chiffrement
  // consomme une clé du ratchet, et trop de clés sautées rendaient un ancien message indéchiffrable.
  eventPushes = new Map<string, { contact: string; payload: string }>();
  // Pushs refusés par le serveur (limite par minute) : on attend avant de réessayer, par contact.
  pushPausedUntil = new Map<string, number>();
  // Tour d'envoi de pushs en cours par contact, et s'il faut en refaire un juste après (wake.ts).
  pushRuns = new Map<string, { since: number; again: boolean; retry: boolean }>();
  // Vrai pendant le traitement d'un push : ce qui y est reçu est confirmé par push aussi (voir messageIO).
  viaPush = false;
  wakeTimer?: ReturnType<typeof setInterval>;
  version = 0;
  listeners = new Set<() => void>();
  // Prévenus quand la liste des contacts change sans passer par l'écran (demande acceptée).
  contactsListeners = new Set<() => void>();
  pairingStarted = false;
  online = true;
  offlineTimer?: ReturnType<typeof setTimeout>;
  watching = false;
  myToken: string | null = null;
  openConversation: string | null = null;
  // Contact de l'appel en cours ou attendu (vague 5) : sa connexion passe avant toutes les autres.
  callContact: string | null = null;
  // Rouvre les connexions voulues (strategy.ts), branché par la façade : calls.ts ne peut pas l'importer.
  reconcileNow: () => void = () => undefined;
  // Vrai quand la conversation ouverte est affichée tout en bas : on lit vraiment les derniers messages.
  atBottom = true;
  lastActivity = 0;
  // Dernière avancée d'un fichier (envoi, dépôt ou réception) : l'envoi en arrière-plan continue tant
  // qu'il avance.
  fileProgressAt = 0;
  sendingFiles = new Set<string>();
  // Pour chaque fichier en cours d'envoi, le nombre de morceaux que le receveur a confirmé.
  confirmedChunks = new Map<string, number>();
  // Taille des morceaux de chaque fichier en cours d'envoi direct, et celle que chaque offre reçue
  // permet (l'expéditeur connaît les gros morceaux).
  sendChunkSizes = new Map<string, number>();
  // Nébula : le receveur a redemandé la suite pendant qu'un envoi direct tournait : l'envoi en cours
  // s'arrête et repart de là (sa réception était figée, ou une nouvelle connexion a pris la suite).
  restartFrom = new Map<string, { from: number; chunk: number }>();
  // Nébula : service de premier plan lancé pour un gros envoi, app ouverte (holdSendService).
  sendServiceHeld = false;
  // Nébula : vidéo en cours de compression avant l'envoi, par contact : son avancée (0 à 1).
  preparing = new Map<string, number>();
  offeredWire = new Map<string, number>();
  // Fichiers en cours de téléchargement depuis le relais, et leur contact (notification de progression).
  relayDownloads = new Map<string, string>();
  incomingFiles = new Map<string, IncomingFile>();
  progress = new Map<string, number>();
  // « écrit… » : jusqu'à quand le contact est considéré en train d'écrire, et notre dernier envoi.
  typingUntil = new Map<string, number>();
  // « enregistre un vocal… » : même principe, jusqu'à quand le contact est en train d'enregistrer.
  recordingUntil = new Map<string, number>();
  // Nébula : jusqu'à quand le pouce du contact est posé (« pouce contre pouce »).
  thumbUntil = new Map<string, number>();
  thumbSyncs = new Map<string, ThumbSync>();
  // Sessions de connexion (regroupement des bulles, lot 8.13).
  sessions = new SessionTracker();
  typingSentAt = new Map<string, number>();
  lastProgressNotify = 0;
  // Les écritures sur le disque se font une par une, dans l'ordre d'arrivée des morceaux.
  writeQueue: Promise<void> = Promise.resolve();

  subscribe =(listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = () => this.version;

  track(work: Promise<unknown>) {
    this.background.add(work);
    work.finally(() => this.background.delete(work)).catch(() => undefined);
  }

  // Les pushs préparés d'avance ne valent plus après un changement de session du ratchet.
  forgetEventPushes(contact: string) {
    for (const [id, entry] of this.eventPushes) if (entry.contact === contact) this.eventPushes.delete(id);
  }

  contactsChanged() {
    this.contactsListeners.forEach((listener) => listener());
    this.notify();
  }

  // Garde (ou fait ouvrir, au prochain tri des connexions) la connexion avec ce contact pendant `ms`.
  thumbSync(contact: string): ThumbSync {
    let sync = this.thumbSyncs.get(contact);
    if (!sync) this.thumbSyncs.set(contact, (sync = new ThumbSync()));
    return sync;
  }

  keepConnected(contact: string, ms: number) {
    this.keepUntil.set(contact, Math.max(this.keepUntil.get(contact) ?? 0, Date.now() + ms));
  }

  // « En ligne » au sens de la personne : le contact a Pear ouvert, pas seulement une connexion technique.
  isContactOnline(contact: string) {
    const link = this.links.get(contact);
    if (link?.status !== 'connected') return false;
    // Pas encore de battement, ou ancienne version : on garde « connecté = en ligne ».
    if (!link.presence || link.presence.fg === null) return true;
    return link.presence.fg && Date.now() - link.presence.at < PRESENCE_MS;
  }

  // Les messages reçus ne comptent comme lus que si on regarde les derniers, pas en étant remonté.
  isReading(contact: string) {
    return this.openConversation === contact && this.atBottom;
  }

  // La session d'un message qui naît maintenant : connexion directe ouverte, ou à distance.
  sessionFor(contact: string) {
    return this.sessions.current(contact, this.links.get(contact)?.status === 'connected' ? 'direct' : 'remote');
  }

  // Les changements d'une même rafale (connexion qui s'ouvre, accusés de lecture, avancement d'un
  // transfert…) ne réveillent les écrans qu'une fois par image : avant, chaque signal redessinait tous
  // les abonnés tout de suite, des dizaines de fois à l'ouverture d'une conversation.
  // La version, elle, change tout de suite : un écran qui se dessine entre-temps lit déjà la bonne.
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  notify() {
    this.version += 1;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.listeners.forEach((listener) => listener());
    }, NOTIFY_FRAME_MS);
  }
}
