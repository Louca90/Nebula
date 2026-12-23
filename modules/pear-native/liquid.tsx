import { ComponentType } from 'react';
import { ViewProps } from 'react-native';
import { requireNativeView } from 'expo';

// Le dégradé liquide à grain de la planche « Dégradés vivants » (shader « Interference »), calculé en direct
// en OpenGL ES 2 (NebulaLiquidView.kt). mode : 0 envoi (la lueur naît sur les bords et gagne le centre au
// pourcentage), 1 coin irisé, 2 fond plein, 3 bouton, 4 encre, 5 horizon, 6 marbre, 7 tourbillon, 8 éclipse,
// 9 liquide sans reflet ; 10 lueur du bord, 11 bouton plein, 12 pochette (planche « Une seule lumière »). palette : cinq couleurs, quinze nombres de 0 à 1. unit : taille du motif en points.
// text : le dégradé ne se voit que dans ce texte ; lift l'éclaircit. progress : 0 à 1. radius : coins arrondis, en points.
// seed : décale le motif d'une bulle à l'autre. still : une seule image fixe (« Réduire les animations »).
export type NebulaLiquidViewProps = ViewProps & {
  mode?: number;
  progress?: number;
  radius?: number;
  // Le rayon des coins pour le dessin seul, sans rogner la vue (le parent s'en charge).
  inner?: number;
  seed?: number;
  still?: boolean;
  palette?: number[];
  unit?: number;
  text?: string;
  lift?: number;
};

export const NebulaLiquidView = requireNativeView<NebulaLiquidViewProps>('NebulaLiquid', 'NebulaLiquidView') as ComponentType<NebulaLiquidViewProps>;
