import { useEffect, useState } from 'react';

// Nébula, planche 10 : le « signe » de la carte. Un toucher envoie un ping en direct à l'autre (comme le
// pouce : jamais stocké ni poussé) ; chez lui, le téléphone vibre deux fois et des ondes partent de ma
// position sur sa carte. Ici, seulement la liste des pings reçus, par contact, pour l'écran.
const received = new Map<string, number>();
const listeners = new Set<() => void>();

export function receivedPing(contact: string, at = Date.now()) {
  received.set(contact, at);
  for (const listener of listeners) listener();
}

export function usePingFrom(contact: string | null | undefined): number {
  const [at, setAt] = useState(() => (contact ? (received.get(contact) ?? 0) : 0));
  useEffect(() => {
    const listener = () => setAt(contact ? (received.get(contact) ?? 0) : 0);
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, [contact]);
  return at;
}
