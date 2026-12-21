import { useSyncExternalStore, type ComponentRef, type RefObject } from 'react';
import type { GestureResponderEvent, View } from 'react-native';

import { ChatMenu, type ChatMenuItem } from '../screens/chat/components/ChatMenu';
import { CallDrop } from '../screens/chat/components/CallDrop';
import { SendMenu } from '../screens/chat/components/SendMenu';
import { ProfilePeek } from '../screens/chat/components/ProfilePeek';
import { haptics } from '../haptics';
import type { Rect } from '../screens/chat/types';

// Les menus qui sortent du bouton (planche « Interactions »), partout dans l'app : un appui long sur une
// ligne, une carte, une date… ouvre son menu depuis l'endroit touché, sur le fond élevé de l'app, et on
// peut le tirer pour l'étirer. Posé tout en haut de l'app (PopMenuHost) : les positions sont celles de la
// fenêtre, quelle que soit la page.
export type PopItem = ChatMenuItem;

// La fiche de l'autre qui sort de sa photo (accueil, carte), les mêmes actions que dans la conversation.
export type PeekProps = Omit<Parameters<typeof ProfilePeek>[0], 'from' | 'onClose'>;

type Current = { kind: 'profile'; from: Rect; props: PeekProps } | { kind: 'menu'; from: Rect; items: PopItem[]; width?: number } | { kind: 'call'; from: Rect; above: boolean; onVoice: () => void; onVideo: () => void } | { kind: 'send'; from: Rect; onSpecial: () => void; onSchedule: () => void } | null;

let current: Current = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function showPopMenu(from: Rect, items: PopItem[], width?: number) {
  haptics.select();
  current = { kind: 'menu', from, items, width };
  emit();
}

// Vocal et vidéo, en deux ronds séparés qui sortent du bouton.
export function showCallDrop(from: Rect, onVoice: () => void, onVideo: () => void, above = false) {
  haptics.select();
  current = { kind: 'call', from, above, onVoice, onVideo };
  emit();
}

// Maintenir Envoyer : « Message spécial » ou « Programmer », depuis le bouton.
export function showSendMenu(from: Rect, onSpecial: () => void, onSchedule: () => void) {
  haptics.select();
  current = { kind: 'send', from, onSpecial, onSchedule };
  emit();
}

export function peekFrom(ref: RefObject<ComponentRef<typeof View> | null>, props: PeekProps) {
  ref.current?.measureInWindow((x, y, width, height) => {
    haptics.select();
    current = { kind: 'profile', from: { x, y, width, height }, props };
    emit();
  });
}

// La place du doigt (appui long sans bouton à mesurer : un jour du calendrier, une ligne).
export function fingerRect(event: GestureResponderEvent): Rect {
  const { pageX, pageY } = event.nativeEvent;
  return { x: pageX - 20, y: pageY - 20, width: 40, height: 40 };
}

export function closePopMenu() {
  current = null;
  emit();
}

// Mesure une vue (le bouton, la ligne) puis ouvre le menu depuis elle.
export function popFrom(ref: RefObject<ComponentRef<typeof View> | null>, items: PopItem[], width?: number) {
  ref.current?.measureInWindow((x, y, w, h) => showPopMenu({ x, y, width: w, height: h }, items, width));
}

export function callFrom(ref: RefObject<ComponentRef<typeof View> | null>, onVoice: () => void, onVideo: () => void, above = false) {
  ref.current?.measureInWindow((x, y, w, h) => showCallDrop({ x, y, width: w, height: h }, onVoice, onVideo, above));
}

export function PopMenuHost() {
  const shown = useSyncExternalStore(subscribe, () => current);
  if (!shown) return null;
  if (shown.kind === 'profile') return <ProfilePeek {...shown.props} from={shown.from} onClose={closePopMenu} />;
  if (shown.kind === 'call') return <CallDrop rect={shown.from} above={shown.above} onVoice={shown.onVoice} onVideo={shown.onVideo} onClose={closePopMenu} />;
  if (shown.kind === 'send') return <SendMenu from={shown.from} onSpecial={shown.onSpecial} onSchedule={shown.onSchedule} onClose={closePopMenu} />;
  return <ChatMenu items={shown.items} from={shown.from} width={shown.width} onClose={closePopMenu} />;
}
