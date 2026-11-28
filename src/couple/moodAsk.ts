import notifee, { AlarmType, AndroidVisibility, RepeatFrequency, TriggerType } from '@notifee/react-native';

import { NOTIFICATION_CHANNEL_ID, NOTIFICATION_SMALL_ICON } from '../config';
import { t } from '../i18n';

// Nébula : chaque matin à 8 h, les humeurs repartent de zéro et une notification demande « Comment
// vas-tu aujourd'hui ? ». Elle reste tant qu'on n'a pas choisi son humeur (ouvrir l'app ne l'efface
// pas) ; un appui ouvre directement le choix de l'humeur.

export const MOOD_ASK_ID = 'mood-ask';
export const MOOD_ASK_HOUR = 8;

// Le dernier « 8 h » passé : une humeur choisie avant ne compte plus pour aujourd'hui.
export function lastMoodReset(now: number): number {
  const date = new Date(now);
  date.setHours(MOOD_ASK_HOUR, 0, 0, 0);
  if (date.getTime() > now) date.setDate(date.getDate() - 1);
  return date.getTime();
}

function nextMoodAsk(now: number): number {
  const date = new Date(lastMoodReset(now));
  date.setDate(date.getDate() + 1);
  return date.getTime();
}

// Programmée à chaque ouverture : une seule notification répétée chaque jour. Refaite si elle manque ou
// si son heure a glissé (changement d'heure : la répétition ajoute 24 h).
export async function scheduleMoodAsk(partnerName: string) {
  const existing = (await notifee.getTriggerNotifications()).find((item) => item.notification.id === MOOD_ASK_ID);
  const at = existing && 'timestamp' in existing.trigger ? existing.trigger.timestamp : null;
  if (at && new Date(at).getHours() === MOOD_ASK_HOUR && new Date(at).getMinutes() === 0) return;
  await notifee.createTriggerNotification(
    {
      id: MOOD_ASK_ID,
      title: t('humeur.demandeTitre'),
      body: t('humeur.demandeTexte', { nom: partnerName }),
      data: { moodAsk: '1' },
      android: {
        channelId: NOTIFICATION_CHANNEL_ID,
        visibility: AndroidVisibility.PRIVATE,
        smallIcon: NOTIFICATION_SMALL_ICON,
        pressAction: { id: 'default' },
      },
    },
    { type: TriggerType.TIMESTAMP, timestamp: nextMoodAsk(Date.now()), repeatFrequency: RepeatFrequency.DAILY, alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE } },
  );
}

// L'humeur est choisie : la question du matin disparaît.
export function clearMoodAsk() {
  notifee.cancelDisplayedNotification(MOOD_ASK_ID).catch(() => undefined);
}

// Demande d'ouvrir le choix de l'humeur (appui sur la notification) : l'onglet Nous l'écoute.
let requests = 0;
let pending = false;
const listeners = new Set<() => void>();
export function requestMoodSheet() {
  requests += 1;
  pending = true;
  listeners.forEach((listener) => listener());
}
export function subscribeMoodSheet(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const moodSheetRequests = () => requests;
// Une demande n'ouvre le choix qu'une fois (l'onglet peut être remonté ensuite).
export function takeMoodSheetRequest() {
  const was = pending;
  pending = false;
  return was;
}
