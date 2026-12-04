import { getLocationMessages } from '../chat/database';
import { isSharing, parseLocationText, SharedLocation } from '../chat/location';

// Nébula : la dernière position que l'autre partage encore (en direct ou envoyée une fois), ou null.
export function partnerLocation(contact: string, now: number): SharedLocation | null {
  for (const message of getLocationMessages()) {
    if (message.contact !== contact || message.mine !== 0) continue;
    const location = parseLocationText(message.text);
    if (location && isSharing(location, now)) return location;
  }
  return null;
}
