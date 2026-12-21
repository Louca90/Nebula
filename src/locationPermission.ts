import { PermissionsAndroid } from 'react-native';

import { log } from './log';

const { ACCESS_COARSE_LOCATION: COARSE, ACCESS_FINE_LOCATION: FINE } = PermissionsAndroid.PERMISSIONS;

// Demande la position précise (GPS) : sans elle, Android arrondit à plusieurs centaines de mètres et la
// distance entre vous n'a pas de sens. Android exige de demander les deux ensemble, et chacun peut encore
// choisir « approximative » : le partage marche alors comme avant.
export async function requestLocation(): Promise<'granted' | 'denied' | 'blocked'> {
  const result = await PermissionsAndroid.requestMultiple([FINE, COARSE]);
  if (result[COARSE] === 'granted' || result[FINE] === 'granted') return 'granted';
  return result[COARSE] === 'never_ask_again' ? 'blocked' : 'denied';
}

// Position approximative seulement : propose une fois par lancement de passer à la précise.
let offered = false;
export async function offerPreciseLocation() {
  if (offered) return;
  try {
    if (!(await PermissionsAndroid.check(COARSE)) || (await PermissionsAndroid.check(FINE))) return;
    offered = true;
    await PermissionsAndroid.requestMultiple([FINE, COARSE]);
  } catch (e) {
    log.warn('position', e);
  }
}
