import { useEffect, type ComponentRef, type RefObject } from 'react';
import type { ScrollView } from 'react-native';

type Tab = 'home' | 'distance' | 'profile';
const listeners = new Set<(tab: Tab) => void>();

// Planche 18 : toucher l'onglet déjà ouvert ramène sa page en haut.
export function emitTabReselect(tab: Tab) {
  for (const listener of listeners) listener(tab);
}

export function useScrollTopOnReselect(tab: Tab, ref: RefObject<ComponentRef<typeof ScrollView> | null>) {
  useEffect(() => {
    const listener = (picked: Tab) => {
      if (picked === tab) ref.current?.scrollTo({ y: 0, animated: true });
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [tab, ref]);
}
