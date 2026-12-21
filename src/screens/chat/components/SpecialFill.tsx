import { useEffect, useState } from 'react';

import { LiquidFill } from '../../../components/liquid';

// Le dégradé rose d'un message spécial. Chaque dégradé vivant a son propre moteur de dessin : au-delà de
// quelques bulles en même temps à l'écran, les suivantes gardent le rose uni de la bulle.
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
  return shown ? <LiquidFill look="liquide" tone="rose" seed={seed} unit={120} /> : null;
}
