import { Linking } from 'react-native';

import { freshLocation, measureLocation } from '../../modules/pear-native';
import { chat } from '../chat/manager';
import { showDialog } from '../components/dialog';
import { t } from '../i18n';
import { requestLocation } from '../locationPermission';
import type { ShareChoice } from '../screens/chat/components/LocationSheet';

// Partager ma position avec l'autre, depuis la conversation ou la page Distance. Vrai si le partage est parti ;
// sinon, la raison est déjà affichée.
export async function shareLocation(contact: string, { seconds, open, once }: ShareChoice): Promise<boolean> {
  try {
    if ((await requestLocation()) !== 'granted') {
      showDialog(t('position.refusee'), t('position.refuseeAide'), [
        { label: t('commun.ouvrirReglages'), onPress: () => Linking.openSettings() },
        { label: t('commun.annuler'), style: 'cancel' },
      ]);
      return false;
    }
    // Une mesure fraîche avant de partager (elle devient la dernière position connue), sinon la dernière connue.
    if (!(await measureLocation(6000))) await freshLocation();
    if (once ? chat.sendCurrentLocation(contact) : chat.startLocation(contact, seconds, open)) return true;
    showDialog(t('position.indisponible'), t('position.indisponibleAide'));
  } catch (e) {
    showDialog(t('position.indisponible'), String(e));
  }
  return false;
}
