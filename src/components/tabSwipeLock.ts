// Une zone qui défile horizontalement sur l'onglet caméra (la bande des filtres) garde le doigt :
// tant qu'elle est touchée, le glissé entre onglets d'App.tsx ne se déclenche pas.
let locked = false;

export function lockTabSwipe(value: boolean) {
  locked = value;
}

export function isTabSwipeLocked() {
  return locked;
}

// Sur la carte, tous les glissés vont à la carte (déplacer, zoomer), sauf ceux qui partent du panneau du
// bas : tant qu'il est touché, glisser à gauche ou à droite change d'onglet.
let mapPanel = false;

export function touchMapPanel(value: boolean) {
  mapPanel = value;
}

export function isMapPanelTouched() {
  return mapPanel;
}
