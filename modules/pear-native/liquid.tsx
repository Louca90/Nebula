import { ComponentType } from 'react';
import { ViewProps } from 'react-native';
import { requireNativeView } from 'expo';

// Le dégradé liquide à grain de la planche « Dégradés vivants » (shader « Interference »), calculé en direct
// en OpenGL ES 2 (NebulaLiquidView.kt). mode : 0 envoi (la lueur naît sur les bords et gagne le centre au
// pourcentage), 1 coin irisé, 2 fond plein. progress : 0 à 1. radius : coins arrondis, en points.
// seed : décale le motif d'une bulle à l'autre. still : une seule image fixe (« Réduire les animations »).
export type NebulaLiquidViewProps = ViewProps & {
  mode?: number;
  progress?: number;
  radius?: number;
  seed?: number;
  still?: boolean;
};

export const NebulaLiquidView = requireNativeView<NebulaLiquidViewProps>('NebulaLiquid', 'NebulaLiquidView') as ComponentType<NebulaLiquidViewProps>;
