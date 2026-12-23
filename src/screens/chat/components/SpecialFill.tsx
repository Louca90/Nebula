import { useEffect, useState } from 'react';

import { EdgeGlow } from '../../../light/parts';

// La lueur rose d'un message spécial (planche « Une seule lumière »). Chaque lueur a son propre moteur de
// dessin : au-delà de quelques bulles en même temps à l'écran, les suivantes gardent la couleur unie.
const MAX_LIVE = 4;
let live = 0;

export function SpecialFill({ seed }: { seed: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (live >= MAX_LIVE) return;
    live++;
    setShown(true);
    return () => {
      live--;
    };
  }, []);
  return shown ? <EdgeGlow color="rose" width={34} corner={26} seed={seed} /> : null;
}
