import { ComponentRef, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import Reanimated from 'react-native-reanimated';
import { Bell, CalendarHeart, Camera, Eye, FileDown, HardDrive, KeyRound, Lock, Moon, Music, Pencil, RefreshCw, Settings, Trash2 } from 'lucide-react-native';
import { connectSpotify, disconnectSpotify, spotifyAvailable, useSpotifyConnected } from '../music/spotify';
import { log } from '../log';
import { usePermissionsMissing } from '../onboarding/permissionStatus';

import { appVersionName, authenticate } from '../../modules/pear-native';
import { getSetting, setSetting } from '../chat/database';
import { Toggle } from '../components/Toggle';
import { chat, MAX_PROFILE_NAME_LENGTH } from '../chat/manager';
import { MediaPicker } from '../components/MediaPicker';
import { ProfilePhotoCropper } from '../components/ProfilePhotoCropper';
import { useBottomBarSpace } from '../components/BottomBar';
import { showDialog } from '../components/dialog';
import { popFrom } from '../components/popMenu';
import { SettingRow, SettingsGroup } from '../components/SettingsGroup';
import type { SettingsPage } from './settings/SettingsPages';
import { useInsets } from '../components/ui';
import { useDates } from '../couple/dates';
import { haptics } from '../haptics';
import { ANGLE, sway, X, Y, type Light } from '../light/arcs';
import { Rise, useLightScroll, useUnits } from '../light/page';
import { EdgeGlow, Face, LightButton, Round, SwapText } from '../light/parts';
import { useScrollTopOnReselect } from '../navigation/tabReselect';
import { fixed, textSheet } from '../theme';
import { BackdropPicker } from '../components/BackdropPicker';
import { t } from '../i18n';
import { PageBackdrop } from '../components/PageBackdrop';

const L = fixed.light;
const SIDE = 20;
const PHOTO = 96;
const GLOW = 26;

// La lumière passe lentement au-dessus de ta photo.
const LIGHT: Light = {
  arc: [0.1, -0.06, -60, 0.3, 0.3, 0.42, 0.6, 0.5],
  idle: [...sway(X, 0.22, 14), ...sway(Y, 0.05, 9), ...sway(ANGLE, 12, 14)],
};

// partnerName : la personne liée (planche « Réglages » : « Lié à Elvira · vérifié »). onUnlink : délier ce téléphone.
type Props = { onSettings: () => void; onStorage: () => void; onPage: (page: SettingsPage) => void; onDates: () => void; partnerName: string | null; partnerVerified: boolean; onUnlink: (() => void) | null };

// L'onglet Profil (planche « Une seule lumière ») : ta photo, dont une lueur fait lentement le tour, ton nom en
// grand, puis les réglages les plus utiles. « Tous les réglages » ouvre le reste.
export function ProfileScreen({ onSettings, onStorage, onPage, onDates, partnerName, partnerVerified, onUnlink }: Props) {
  const permissionsMissing = usePermissionsMissing();
  const spotifyConnected = useSpotifyConnected();
  const dates = useDates();
  const { top } = useInsets();
  const { k } = useUnits();
  const onScroll = useLightScroll();
  const barSpace = useBottomBarSpace();
  const saved = chat.getMyProfile();
  const [name, setName] = useState(saved.name ?? '');
  const [photo, setPhoto] = useState(saved.photo);
  const [editingName, setEditingName] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<ComponentRef<typeof Reanimated.ScrollView>>(null);
  useScrollTopOnReselect('profile', scrollRef);
  const [lockOn, setLockOn] = useState(() => getSetting('app_lock') === '1');
  // On vérifie que l'empreinte ou le code marche avant d'activer : sinon on s'enfermerait dehors.
  const changeLock = async (value: boolean) => {
    if (value) {
      const result = await authenticate(t('reglages.verrouTitre'));
      if (result === 'unavailable') return showDialog(t('reglages.verrou'), t('reglages.verrouIndisponible'));
      if (result !== 'ok') return;
    }
    setLockOn(value);
    setSetting('app_lock', value ? '1' : null);
  };

  // La galerie de Pear, une seule photo : elle passe par le recadrage en carré, puis est gardée tout de suite.
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [cropping, setCropping] = useState<string | null>(null);

  const save = async (nextName: string, nextPhoto: string | null) => {
    try {
      await chat.saveProfile(nextName.trim(), nextPhoto);
      setPhoto(chat.getMyProfile().photo);
    } catch (e) {
      showDialog(t('commun.enregistrementImpossible'), String(e));
    }
  };

  const toggleName = () => {
    if (!editingName) {
      setEditingName(true);
      setTimeout(() => input.current?.focus(), 50);
      return;
    }
    haptics.action();
    Keyboard.dismiss();
    setEditingName(false);
    input.current?.blur();
    if (name.trim() !== (saved.name ?? '')) save(name, photo);
  };

  const removePhoto = () => {
    setPhoto(null);
    save(name, null);
  };
  // Le crayon : le menu sort du rond (nom, photo) ; pendant qu'on écrit le nom, il devient une coche.
  const pencil = useRef<ComponentRef<typeof View>>(null);
  const edit = () => {
    if (editingName) return toggleName();
    popFrom(pencil, [
      { icon: Pencil, label: t('profil.modifierNom'), onPress: toggleName },
      { icon: Camera, label: t('profil.choisirPhoto'), onPress: () => setGalleryOpen(true) },
      ...(photo ? [{ icon: Trash2, label: t('profil.retirerPhoto'), danger: true, onPress: removePhoto }] : []),
    ]);
  };

  return (
    <View style={styles.screen}>
      <PageBackdrop page="profil" light={LIGHT} />
      <Reanimated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: top + 22, paddingBottom: barSpace + 24, paddingHorizontal: SIDE }}
        keyboardShouldPersistTaps="handled"
      >
        <Rise style={styles.head}>
          <Pressable onPress={() => setGalleryOpen(true)} accessibilityRole="button" accessibilityLabel={t('profil.choisirPhoto')} style={styles.photo}>
            <EdgeGlow color="violet" width={GLOW} corner={PHOTO / 2} />
            <Face uri={photo} name={name} size={PHOTO - 8} />
          </Pressable>
          <Round icon={editingName ? 'check' : 'pencil'} size={44} active={editingName} viewRef={pencil} label={editingName ? t('commun.enregistrer') : t('lumiere.modifierProfil')} onPress={edit} />
        </Rise>
        <Rise i={1} style={styles.who}>
          {editingName ? (
            <TextInput
              ref={input}
              style={[styles.name, styles.nameInput, { fontSize: 34 * k, lineHeight: 40 * k }]}
              value={name}
              onChangeText={setName}
              onSubmitEditing={toggleName}
              placeholder={t('profil.commentPresenter')}
              placeholderTextColor={L.idle}
              maxLength={MAX_PROFILE_NAME_LENGTH}
              returnKeyType="done"
            />
          ) : (
            <Text onPress={toggleName} style={[styles.name, { fontSize: 34 * k, lineHeight: 40 * k }]} numberOfLines={1}>
              {name || t('profil.commentPresenter')}
            </Text>
          )}
          <SwapText text={partnerName ? (partnerVerified ? t('profil.lieVerifie', { nom: partnerName }) : t('profil.lie', { nom: partnerName })) : t('profil.pasLie')} style={styles.linked} numberOfLines={1} />
        </Rise>

        <Rise i={2} style={styles.groups}>
          <SettingsGroup>
            <SettingRow icon={Bell} label={t('commun.notifications')} onPress={() => onPage('notifications')} />
            <SettingRow icon={Lock} label={t('reglages.verrou')} detail={lockOn ? t('reglages.verrouActif') : t('profil.desactive')} right={<Toggle value={lockOn} onChange={changeLock} label={t('reglages.verrou')} />} />
            <SettingRow icon={CalendarHeart} label={t('nous.nosDates')} value={dates.dates.length > 0 ? String(dates.dates.length) : undefined} onPress={onDates} />
            {spotifyAvailable() && (
              <SettingRow
                icon={Music}
                label="Spotify"
                // L'état actuel (« Connecté »), pas l'action suivante. Se déconnecter demande confirmation.
                detail={spotifyConnected ? t('musique.connecteAide') : t('musique.connecterAide')}
                value={spotifyConnected ? t('musique.etatConnecte') : t('musique.etatDeconnecte')}
                onPress={() => {
                  if (!spotifyConnected) {
                    connectSpotify().catch((e) => log.warn('spotify', e));
                    return;
                  }
                  showDialog(t('musique.deconnecterQuestion'), t('musique.deconnecterAide'), [
                    { label: t('musique.deconnecter'), style: 'danger', onPress: () => disconnectSpotify().catch((e) => log.warn('spotify', e)) },
                    { label: t('commun.annuler'), style: 'cancel' },
                  ]);
                }}
              />
            )}
            <SettingRow icon={RefreshCw} label={t('profil.misesAJour')} value={appVersionName() ?? ''} onPress={() => onPage('updates')} />
          </SettingsGroup>
        </Rise>

        <Rise i={3} style={styles.groups}>
          <SettingsGroup title={t('fonds.titre')} before={<BackdropPicker />} />
        </Rise>

        <Rise i={4} style={styles.groups}>
          <SettingsGroup title={t('profil.groupeGeneral')}>
            <SettingRow icon={Moon} label={t('profil.apparence')} onPress={() => onPage('appearance')} />
            <SettingRow icon={Eye} label={t('reglages.confidentialite')} detail={t('profil.confidentialiteAide')} onPress={() => onPage('privacy')} />
            <SettingRow icon={KeyRound} label={t('priseEnMain.pageTitre')} right={permissionsMissing ? <View style={styles.dot} /> : undefined} onPress={() => onPage('permissions')} />
            <SettingRow icon={HardDrive} label={t('stockage.titre')} onPress={onStorage} />
            <SettingRow icon={FileDown} label={t('sauvegarde.chiffree')} onPress={() => onPage('backup')} />
            <SettingRow icon={Settings} label={t('profil.tousReglages')} onPress={onSettings} />
          </SettingsGroup>
        </Rise>

        {/* Délier ce téléphone, tout en bas, en rouge, toujours confirmé. */}
        {onUnlink && (
          <Rise i={5} style={styles.groups}>
            <LightButton label={t('profil.delier')} icon="out" color="rouge" onPress={onUnlink} />
          </Rise>
        )}
      </Reanimated.ScrollView>
      {galleryOpen && (
        <MediaPicker
          single
          onPick={([picked]) => {
            setGalleryOpen(false);
            if (picked) setCropping(picked.uri);
          }}
          onClose={() => setGalleryOpen(false)}
        />
      )}
      {cropping && (
        <ProfilePhotoCropper
          uri={cropping}
          onDone={(uri) => {
            setPhoto(uri);
            save(name, uri);
          }}
          onClose={() => setCropping(null)}
        />
      )}
    </View>
  );
}

const styles = textSheet({
  // Transparent : la lumière de l'app passe derrière.
  screen: { flex: 1 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  // C'est la photo qui rogne la lueur : elle ne dépasse jamais du rond.
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2, marginLeft: -4, padding: 4, overflow: 'hidden' },
  who: { marginTop: 18 },
  name: { fontWeight: '600', letterSpacing: -1, color: L.ink },
  nameInput: { padding: 0, borderBottomWidth: 1.5, borderBottomColor: L.lilac },
  linked: { marginTop: 1, fontSize: 16, lineHeight: 22, color: L.soft },
  groups: { marginTop: 22 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: L.lilac },
});
