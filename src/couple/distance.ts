import { useEffect, useState } from 'react';
import { PermissionsAndroid } from 'react-native';

import { lastKnownLocation } from '../../modules/pear-native';
import { getLocationMessages } from '../chat/database';
import { distanceKm, isSharing, parseLocationText, type SharedLocation } from '../chat/location';
import { log } from '../log';

type Place = { latitude: number; longitude: number };

// Où nous sommes : sa dernière position partagée, et la mienne (celle que je lui partage, sinon la dernière
// connue du téléphone). located : l'autorisation de position est déjà donnée.
export function placesOf(contact: string, located: boolean, now: number): { theirs: SharedLocation | null; mine: Place | null } {
  let theirs: SharedLocation | null = null;
  let mine: Place | null = null;
  for (const message of getLocationMessages()) {
    if (message.contact !== contact) continue;
    const location = parseLocationText(message.text);
    if (!location || !isSharing(location, now)) continue;
    if (message.mine === 0 && !theirs) theirs = location;
    if (message.mine === 1 && !mine) mine = location;
  }
  if (!mine && located) {
    try {
      mine = lastKnownLocation();
    } catch (e) {
      log.warn('distance', e);
    }
  }
  return { theirs, mine };
}

// La distance entre nous, ou null si l'une des deux positions manque.
export function distanceBetween(contact: string, located: boolean, now: number): number | null {
  const { theirs, mine } = placesOf(contact, located, now);
  return theirs && mine ? distanceKm(mine, theirs) : null;
}

// L'autorisation de position, relue de temps en temps (elle peut changer dans les réglages d'Android).
export function useLocated(tick: number): boolean {
  const [located, setLocated] = useState(false);
  useEffect(() => {
    PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION)
      .then(setLocated)
      .catch((e) => log.warn('distance', e));
  }, [tick]);
  return located;
}
