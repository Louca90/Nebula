import { ComponentType, Ref } from 'react';
import { ViewProps } from 'react-native';
import { requireNativeView } from 'expo';

// La lumière unique de la planche « Une seule lumière pour toute l'app » (NebulaLightView.kt). Tout ce qui
// bouge en continu est calculé côté natif, à trente images par seconde.
// arcs : deux lumières de huit nombres (voir src/light/arcs.ts). colors : quatre couleurs pour chacune.
// idle : la respiration, six nombres par mouvement. glint : le reflet qui court dessus. center : le point
// d'où partent les anneaux. speed : la part du chemin faite à chaque trentième de seconde.
export type NebulaLightHandle = {
  // La lumière est tout de suite à cette place, puis repart vers la sienne.
  jump: (arcs: number[]) => Promise<void>;
  // Un anneau fin : durée en secondes, épaisseur, force, ce qu'il ajoute à l'autre lumière en arrivant.
  ripple: (seconds: number, width: number, strength: number, gift: number) => Promise<void>;
};

export type NebulaLightViewProps = ViewProps & {
  arcs: number[];
  colors: number[];
  idle?: number[];
  glint?: number[];
  center?: number[];
  speed?: number;
  energy?: number;
  level?: number;
  dose?: number;
  still?: boolean;
  paused?: boolean;
  ref?: Ref<NebulaLightHandle>;
};

export const NebulaLightView = requireNativeView<NebulaLightViewProps>('NebulaLight') as ComponentType<NebulaLightViewProps>;
