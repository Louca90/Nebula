import { useSyncExternalStore } from 'react';

import { haptics } from '../../haptics';

// Planche 15 : après l'appui long sur une bulle, le doigt peut glisser jusqu'à une réaction sans se
// lever. La bulle transmet ses mouvements ici ; la barre de réactions y inscrit la place de chaque
// réaction ; lâcher sur l'une d'elles l'envoie.
type Rect = { x: number; y: number; width: number; height: number };

const SLOP = 8;
let targets: (Rect | null)[] = [];
let hovered: number | null = null;
let drop: ((index: number) => void) | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function setDragTarget(index: number, rect: Rect | null) {
  targets[index] = rect;
}

export function startDragTargets(onDrop: (index: number) => void) {
  targets = [];
  hovered = null;
  drop = onDrop;
  notify();
}

export function stopDragTargets() {
  targets = [];
  drop = null;
  if (hovered !== null) {
    hovered = null;
    notify();
  }
}

export function hitTarget(x: number, y: number, rects: (Rect | null)[], slop = SLOP): number | null {
  for (let index = 0; index < rects.length; index++) {
    const rect = rects[index];
    if (rect && x >= rect.x - slop && x <= rect.x + rect.width + slop && y >= rect.y - slop && y <= rect.y + rect.height + slop) return index;
  }
  return null;
}

export function dragMove(x: number, y: number) {
  if (!drop) return;
  const next = hitTarget(x, y, targets);
  if (next === hovered) return;
  hovered = next;
  if (next !== null) haptics.tick();
  notify();
}

export function dragEnd(cancelled = false) {
  const index = hovered;
  const onDrop = drop;
  if (hovered !== null) {
    hovered = null;
    notify();
  }
  if (!cancelled && index !== null && onDrop) onDrop(index);
}

export function useDragHovered() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => hovered,
  );
}
