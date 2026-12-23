import { ComponentRef, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, ScrollView, TextInput, View } from 'react-native';
import Reanimated from 'react-native-reanimated';
import { Bell, Search, Timer, Trash2 } from 'lucide-react-native';

import { ContactProfile, deleteMessages, getMediaMessages, getMutedKinds, getPartnerKey, MessageKind, setMutedKinds } from '../chat/database';
import { EPHEMERAL_CHOICES } from '../chat/ephemeral';
import { useHiddenMedia } from '../chat/hiddenMedia';
import { formatDistance } from '../chat/location';
import { chat } from '../chat/manager';
import { CropTabs } from '../components/CropTabs';
import { showDialog } from '../components/dialog';
import { nearestCity } from '../components/editor/cities';
import { callFrom } from '../components/popMenu';
import { SettingRow, SettingsGroup } from '../components/SettingsGroup';
import { Toggle } from '../components/Toggle';
import { Header, Screen, useInsets } from '../components/ui';
import { distanceBetween, placesOf, useLocated } from '../couple/distance';
import { useMoods } from '../couple/mood';
import { lastMoodReset } from '../couple/moodAsk';
import { haptics } from '../haptics';
import { t, TextKey } from '../i18n';
import { FORCE, pulse, sway, X, type Light, QUIET } from '../light/arcs';
import { PageLight, Rise, useLightScroll, useUnits } from '../light/page';
import { LightButton, Round, RoundAction } from '../light/parts';
import { enterUp, popOut } from '../motion';
import { isListeningNow, spotifyAvailable, useMusic } from '../music/spotify';
import { createStyles, fixed, spacing, useColors } from '../theme';
import type { ChatIntent } from './chat/ChatScreen';
import { ROUTE } from './chat/constants';
import { ephemeralLabel } from './chat/format';
import { type CardLine, ContactCard } from './contact/ContactCard';
import { ContactMedia } from './contact/ContactMedia';
import { PartnerNowCard } from './contact/PartnerNowCard';
import { relativeTime } from './home/listFormat';

type Props = {
  initialName: string;
  // Le nom et la photo choisis par le contact lui-même.
  profile: ContactProfile;
  isNew: boolean;
  onBack: () => void;
  onSave: (name: string) => void;
  onRemove: () => void;
  blocked: boolean;
  onToggleBlock: () => void;
  contactKey: string;
  // Le code de vérification : au dos de la carte.
  code: string[];
  verified: boolean;
  onVerify: () => void;
  initialTab?: Tab;
  // Ouvre la conversation pour une action (recherche, position, éphémères), ou simplement pour écrire.
  onOpen: (intent?: ChatIntent) => void;
  onNotifications: () => void;
  onMap: () => void;
  onMusic: () => void;
};

type Tab = 'profile' | 'media';

const TAB_MS = 240;
const SIDE = 20;

// Notifications de la conversation, dans l'ordre de l'écran des notifications.
const NOTIF_KINDS: { kind: MessageKind; label: TextKey }[] = [
  { kind: 'text', label: 'notifs.messages' },
  { kind: 'image', label: 'notifs.photos' },
  { kind: 'video', label: 'notifs.videos' },
  { kind: 'audio', label: 'notifs.vocaux' },
  { kind: 'file', label: 'notifs.fichiers' },
];

function notificationsLabel(contactKey: string) {
  const muted = getMutedKinds(contactKey);
  const muteds = NOTIF_KINDS.filter(({ kind }) => muted.includes(kind));
  if (muteds.length === 0) return t('contact.notifToutes');
  if (muteds.length === NOTIF_KINDS.length) return t('contact.notifAucune');
  return t('contact.notifSauf', { liste: muteds.map(({ label }) => t(label).toLocaleLowerCase()).join(', ') });
}

export function ContactScreen({ initialName, profile, isNew, initialTab = 'profile', onBack, onSave, onRemove, blocked, onToggleBlock, contactKey, code, verified, onVerify, onOpen, onNotifications, onMap, onMusic }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const [name, setName] = useState(initialName);
  const [tab, setTab] = useState<Tab>(initialTab);
  // Couper le son = toutes les notifications de ce contact coupées d'un coup.
  const [muted, setMuted] = useState(() => !isNew && getMutedKinds(contactKey).length === NOTIF_KINDS.length);
  const toggleMute = () => {
    haptics.action();
    const next = !muted;
    setMutedKinds(contactKey, next ? NOTIF_KINDS.map(({ kind }) => kind) : []);
    setMuted(next);
  };
  const [allMedia] = useState(() => (isNew ? [] : getMediaMessages(contactKey)));
  // Les médias masqués de la galerie ne s'affichent pas ici non plus.
  const messages = useHiddenMedia().visible(allMedia);
  // Présence du contact : l'écran suit les changements de connexion.
  useSyncExternalStore(chat.subscribe, chat.getVersion);

  const { width, k } = useUnits();
  const { top } = useInsets();
  const onScroll = useLightScroll();
  const callRef = useRef<ComponentRef<typeof View>>(null);
  // Ce qui se passe pour l'autre en ce moment : son humeur, sa musique, la distance.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const mood = useMoods().theirs;
  const { theirs: track } = useMusic();
  const located = useLocated(now);
  const partner = getPartnerKey() === contactKey;

  const online = chat.isContactOnline(contactKey);
  const { route, status } = chat.getLink(contactKey);
  const presence = !chat.isOnline()
    ? t('chat.vousHorsLigne')
    : online
      ? route ? t('contact.enLigneVia', { route: ROUTE[route] }) : t('chat.connecte')
      : status === 'connecting'
        ? t('contact.connexion')
        : t('chat.contactHorsLigne');

  const ephemeral = isNew ? null : chat.getEphemeral(contactKey);
  const renamed = name.trim() !== initialName && name.trim().length > 0;

  const confirmClear = () => {
    showDialog(t('liste.supprimerQuestion'), t('liste.supprimerAide', { nom: initialName }), [
      {
        label: t('commun.supprimer'),
        style: 'danger',
        onPress: () => {
          deleteMessages(contactKey);
          chat.refresh();
        },
      },
      { label: t('commun.annuler'), style: 'cancel' },
    ]);
  };

  const nameField = (
    <TextInput
      style={styles.input}
      value={name}
      onChangeText={setName}
      placeholder={t('contact.nomContact')}
      placeholderTextColor={colors.textMuted}
      accessibilityLabel={t('contact.nom')}
      maxLength={40}
    />
  );

  if (isNew) {
    return (
      <Screen>
        <PageLight light={QUIET.demandes} />
        <Header title={t('contact.nouveau')} onBack={onBack} />
        <KeyboardAvoidingView behavior="padding" style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {nameField}
            <LightButton label={t('commun.enregistrer')} icon="check" color="violet" onPress={() => onSave(name.trim() || t('app.contact'))} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Screen>
    );
  }

  const lines: CardLine[] = [];
  if (partner && mood && mood.at >= lastMoodReset(now)) lines.push({ icon: 'moon', text: `${t(`humeur.${mood.mood}`)}, ${relativeTime(mood.at, now)}` });
  if (partner && track) lines.push({ icon: 'note', text: isListeningNow(track, now) ? track.title : `${track.title}, ${relativeTime(track.at, now)}` });
  const { theirs: theirPlace } = placesOf(contactKey, false, now);
  const away = distanceBetween(contactKey, located, now);
  if (theirPlace) {
    const city = nearestCity(theirPlace);
    const where = away !== null ? t('lumiere.aDistance', { distance: formatDistance(away, t('position.virgule')) }) : (city ?? '');
    if (where) lines.push({ icon: 'pin', text: theirPlace.once ? where : t('lumiere.partageDirect', { texte: where }) });
  }

  // Messages éphémères : l'interrupteur les coupe, ou demande d'abord leur durée.
  const toggleEphemeral = (on: boolean) => {
    if (!on) {
      chat.setEphemeral(contactKey, 0);
      return;
    }
    showDialog(t('ephemere.titre'), t('ephemere.aide'), [
      ...EPHEMERAL_CHOICES.map((seconds) => ({ label: ephemeralLabel(seconds), onPress: () => chat.setEphemeral(contactKey, seconds) })),
      { label: t('commun.annuler'), style: 'cancel' as const },
    ]);
  };

  return (
    <Screen>
      <PageLight light={LIGHT} />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <Reanimated.ScrollView onScroll={onScroll} overScrollMode="never" scrollEventThrottle={16} contentContainerStyle={[styles.content, { paddingTop: Math.max(12, 44 - top) }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Rise style={styles.header}>
            <Round icon="back" size={44} label={t('commun.retour')} onPress={onBack} />
            <View style={styles.flex} />
            <Round icon="bell" size={44} active={muted} role="switch" label={muted ? t('contact.silencieux') : t('contact.couperSon')} onPress={toggleMute} />
          </Rise>

          <Rise i={1} style={styles.cardWrap}>
            <ContactCard
              k={k}
              width={width - 2 * SIDE}
              name={initialName}
              photoUri={profile.photo_uri}
              status={presence}
              lines={lines}
              code={code}
              verified={verified}
              onVerify={() => {
                haptics.success();
                onVerify();
              }}
              onHeart={() => chat.sendThought(contactKey)}
            />
          </Rise>

          <Rise i={2} style={styles.actions}>
            <RoundAction turn={0} icon="chat" label={t('contact.ecrire')} onPress={() => onOpen()} />
            <RoundAction
              turn={1.5}
              icon="phone"
              viewRef={callRef}
              label={t('nous.appeler')}
              onPress={() => chat.startCall(contactKey, false)}
              onLongPress={() => callFrom(callRef, () => chat.startCall(contactKey, false), () => chat.startCall(contactKey, true))}
            />
            <RoundAction turn={3} icon="pin" label={t('lumiere.distance')} onPress={onMap} />
            {spotifyAvailable() ? <RoundAction turn={4.5} icon="note" label={t('musique.titre')} onPress={onMusic} /> : <RoundAction turn={4.5} icon="search" label={t('contact.rechercher')} onPress={() => onOpen('search')} />}
          </Rise>

          <Rise i={3} style={styles.below}>
            <SettingsGroup>
              <SettingRow icon={Timer} label={t('contact.ephemeres')} detail={ephemeral ? ephemeralLabel(ephemeral) : undefined} right={<Toggle value={!!ephemeral} onChange={toggleEphemeral} label={t('contact.ephemeres')} />} />
              <SettingRow icon={Bell} label={t('contact.notifications')} detail={notificationsLabel(contactKey)} onPress={onNotifications} />
              <SettingRow icon={Search} label={t('contact.rechercher')} onPress={() => onOpen('search')} />
              <SettingRow icon={Trash2} label={t('contact.vider')} detail={t('contact.viderAide')} onPress={confirmClear} />
            </SettingsGroup>

            <CropTabs
              options={[
                { value: 'profile', label: t('contact.ongletProfil') },
                { value: 'media', label: t('contact.ongletMediasNombre', { n: messages.length }) },
              ]}
              value={tab}
              onChange={setTab}
            />

            <Reanimated.View key={tab} entering={enterUp(10, TAB_MS)} style={styles.tabContent}>
              {tab === 'media' ? (
                <ContactMedia messages={messages} />
              ) : (
                <>
                  {/* Nébula : sa position et ce qu'il écoute, en images. */}
                  <PartnerNowCard contactKey={contactKey} name={initialName} />
                  {nameField}
                  {renamed && (
                    <Reanimated.View entering={enterUp(6)} exiting={popOut()}>
                      <LightButton label={t('commun.enregistrer')} icon="check" color="violet" onPress={() => onSave(name.trim())} />
                    </Reanimated.View>
                  )}
                </>
              )}
            </Reanimated.View>
          </Rise>
        </Reanimated.ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

// Une grande nappe pâle derrière la carte, qui passe lentement d'un bord à l'autre.
const LIGHT: Light = { arc: [0.5, 290 / 328, -90, 0.2, 0.62, 0.62, 1.1, 0.5], idle: [...sway(X, 0.3, 11), ...pulse(FORCE, 0.25, 8)] };

const useStyles = createStyles((colors) => ({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SIDE,
    paddingBottom: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardWrap: {
    marginTop: 14,
  },
  actions: {
    flexDirection: 'row',
    marginTop: 26,
  },
  below: {
    marginTop: 20,
    gap: 18,
  },
  tabContent: {
    gap: 14,
  },
  input: {
    height: 56,
    borderRadius: 28,
    paddingHorizontal: 22,
    marginBottom: 2,
    fontSize: 16,
    color: colors.text,
    backgroundColor: fixed.light.small,
  },
}));
