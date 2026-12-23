import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated, { FadeIn, FadeOut, useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { measureLocation } from '../../modules/pear-native';
import { getContactProfile } from '../chat/database';
import { distanceKm, isFresh, LOCATION_DURATIONS } from '../chat/location';
import { chat } from '../chat/manager';
import { useBottomBarSpace } from '../components/BottomBar';
import { nearestCity } from '../components/editor/cities';
import { useTabSwipeGesture } from '../components/tabSwipeLock';
import { useInsets } from '../components/ui';
import { placesOf, useLocated } from '../couple/distance';
import { shareLocation } from '../couple/shareLocation';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { OUTER, pulse, shuttle, type Light } from '../light/arcs';
import { Glide, Rise, useInFront, useLight, useUnits } from '../light/page';
import { Face, fitSize, LightButton, RollNumber, Round, SwapText } from '../light/parts';
import { log } from '../log';
import { useBackInterceptor } from '../navigation/backInterceptors';
import { Contact } from '../storage';
import { fixed, motion, textSheet } from '../theme';
import { LocationSheet, type ShareChoice } from './chat/components/LocationSheet';
import { remainingLabel } from './map/LivePill';
import { MapScreen } from './MapScreen';

// La page Position (planche « Une seule lumière ») : les kilomètres entre vous en grand, vos deux photos au bout
// de la lumière, et un reflet qui va de l'une à l'autre. La carte s'ouvre par-dessus.
const L = fixed.light;
const TICK_MS = 15_000;
const FACE = 60;
const RING = 4;
const TRIP = 7.6;
const DONE_MS = 3200;
const HOUR: ShareChoice = { seconds: LOCATION_DURATIONS[1], open: false };

type Props = {
  contacts: Contact[];
  focus: string | null;
  // Ouverte depuis une position reçue : la carte tout de suite.
  onMap?: boolean;
  onOpenChat: (publicKey: string, intent?: 'search') => void;
  onProfile: (publicKey: string) => void;
  onMedia: (publicKey: string) => void;
};

// « 391 kilomètres », « 3,4 kilomètres », « 240 mètres ».
function spoken(km: number): { value: string; unit: string } {
  if (km < 0.995) return { value: String(Math.max(10, Math.round((km * 1000) / 10) * 10)), unit: t('lumiere.metresEntreVous') };
  const value = km < 10 ? km.toFixed(1).replace('.', t('position.virgule')) : String(Math.round(km));
  return { value, unit: km < 2 ? t('lumiere.kilometreEntreVous') : t('lumiere.kilometresEntreVous') };
}

// Une photo au bout de la lumière : elle s'entoure quand le reflet arrive jusqu'à elle.
function End({ trip, side, k, children }: { trip: SharedValue<number>; side: 1 | -1; k: number; children: ReactNode }) {
  const size = (FACE + RING * 2) * k;
  const ring = useAnimatedStyle(() => {
    const near = Math.max(0, side * trip.get() - 0.72) / 0.28;
    return { opacity: near, transform: [{ scale: (FACE + RING * 2 * near) / (FACE + RING * 2) }] };
  });
  return (
    <View>
      <Reanimated.View pointerEvents="none" style={[styles.ring, { left: -RING * k, top: -RING * k, width: size, height: size, borderRadius: size / 2, borderWidth: RING * k }, ring]} />
      {children}
    </View>
  );
}

export function DistanceScreen({ contacts, focus, onMap = false, onOpenChat, onProfile, onMedia }: Props) {
  useSyncExternalStore(chat.subscribe, chat.getVersion);
  const partner = contacts.find((contact) => !contact.pending) ?? null;
  const key = partner?.publicKey ?? '';
  const { width, height, tall, k } = useUnits();
  const { top } = useInsets();
  const bottom = useBottomBarSpace();
  const inFront = useInFront();
  const mine = chat.getMyProfile();

  const [map, setMap] = useState(onMap);
  useBackInterceptor(map, () => setMap(false));
  const [choosing, setChoosing] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => AppState.currentState === 'active' && setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const located = useLocated(now);
  // Ma position est remesurée en arrivant, si le téléphone y est déjà autorisé.
  useEffect(() => {
    if (!located) return;
    measureLocation()
      .then(() => setNow(Date.now()))
      .catch((e) => log.warn('distance', e));
  }, [located]);

  const places = placesOf(key, located, now);
  const km = places.mine && places.theirs ? distanceKm(places.mine, places.theirs) : null;
  const said = km === null ? null : spoken(km);
  const share = key ? chat.locationShare(key) : null;
  const name = partner?.name ?? t('app.contact');

  // « Partagée une heure », un moment, puis le bouton propose d'arrêter.
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);
  const start = async (choice: ShareChoice) => {
    if (!partner || busy) return;
    setChoosing(false);
    setBusy(true);
    const sent = await shareLocation(partner.publicKey, choice);
    setBusy(false);
    if (!sent) return;
    haptics.success();
    setNow(Date.now());
    setDone(true);
  };

  const y = (322 / 692) * tall;
  const strong = busy || done;
  const light: Light = {
    arc: strong ? [0.5, y, -90, 1.55, 0.28, 0.05, 0.7, 1.35] : [0.5, y, -90, 1.55, 0.2, 0.03, 0.58, 1],
    idle: pulse(OUTER, 0.2, 8),
    glint: shuttle(TRIP, 0.095, 0.9, 0.4),
  };
  // La carte a son propre fond : la lumière s'arrête dessous.
  useLight(map ? null : light);

  // Le même aller-retour que le reflet de la lumière, lu sur la même horloge (celle du téléphone).
  const trip = useSharedValue(0);
  useFrameCallback(({ timestamp }) => {
    if (inFront && !motion.reduced) trip.set(Math.sin((((timestamp / 1000) % TRIP) / TRIP) * 2 * Math.PI));
  });

  // Changer d'onglet en glissant ; la carte, elle, garde ses glissés.
  const swipe = useTabSwipeGesture(!map, { edges: true });

  const place = (at: { latitude: number; longitude: number } | null) => (at ? nearestCity(at) : null);
  const mySide = place(places.mine) ?? t('lumiere.positionInconnue');
  const theirSide = places.theirs ? (place(places.theirs) ?? (isFresh(places.theirs, now) ? t('carte.enDirect') : '')) : t('lumiere.positionPasPartagee');
  const caption = share
    ? share.open
      ? t('lumiere.teVoitOuvert', { nom: name })
      : t('lumiere.teVoitEncore', { nom: name, reste: remainingLabel(share.until - now) })
    : t('lumiere.positionChezToi');

  const size = said ? fitSize(said.value, 136 * k, -0.06, width - 40) : 0;

  return (
    <View style={styles.fill}>
      <GestureDetector gesture={swipe}>
        <View collapsable={false} style={styles.fill}>
          <Rise style={[styles.top, { top: top + 10 }]}>
            {partner && <Round icon="clock" label={t('lumiere.autreDuree')} size={44} onPress={() => setChoosing(true)} />}
            <View style={styles.space} />
            <Round icon="map" label={t('carte.voir')} size={44} onPress={() => setMap(true)} />
          </Rise>

          <View pointerEvents="none" style={[styles.middle, { top: top + 54, height: y * width - 40 * k - top - 54 }]}>
            {said ? (
              <>
                <Rise i={1}>
                  <RollNumber value={said.value} size={size} />
                </Rise>
                <Rise i={2}>
                  <SwapText text={said.unit} style={styles.unit} />
                </Rise>
              </>
            ) : (
              <Rise i={1} style={styles.none}>
                <Text style={[styles.noneTitle, { fontSize: 34 * k, lineHeight: 40 * k }]}>{t('lumiere.pasDeDistance')}</Text>
                <Text style={styles.noneText}>{t('lumiere.pasDeDistanceAide')}</Text>
              </Rise>
            )}
          </View>

          <Rise i={3} pointerEvents="box-none" style={[styles.ends, { top: y * width + 4 * k }]}>
            <End trip={trip} side={-1} k={k}>
              <Face uri={mine.photo} name={mine.name ?? t('carte.toi')} size={FACE * k} />
            </End>
            <End trip={trip} side={1} k={k}>
              <Pressable onPress={() => partner && onProfile(partner.publicKey)} accessibilityRole="button" accessibilityLabel={t('menu.voirProfil')}>
                <Glide id="av">
                  <Face uri={getContactProfile(key).photo_uri} name={name} size={FACE * k} />
                </Glide>
              </Pressable>
            </End>
          </Rise>
          <Rise i={4} pointerEvents="none" style={[styles.names, { top: y * width + 76 * k }]}>
            <View style={styles.half}>
              <Text style={styles.name}>{t('carte.toi')}</Text>
              <SwapText text={mySide} style={styles.city} numberOfLines={1} />
            </View>
            <View style={[styles.half, styles.right]}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <SwapText text={theirSide} style={[styles.city, styles.alignRight]} numberOfLines={1} />
            </View>
          </Rise>

          <View pointerEvents="box-none" style={[styles.foot, { bottom: bottom + 14 }]}>
            <Rise i={5}>
              <SwapText id={share ? 'on' : 'off'} text={caption} style={styles.caption} numberOfLines={2} />
            </Rise>
            <Rise i={6}>
              {share && !strong ? (
                <LightButton label={t('position.arreter')} icon="close" onPress={() => partner && chat.stopLocation(partner.publicKey)} />
              ) : (
                <LightButton label={done ? t('lumiere.partageeOk') : t('lumiere.partagerHeure')} icon={done ? 'check' : 'pin'} color="bleu" disabled={!partner} onPress={() => !strong && start(HOUR)} />
              )}
            </Rise>
          </View>
        </View>
      </GestureDetector>

      {map && (
        <Reanimated.View entering={onMap ? undefined : FadeIn.duration(320)} exiting={FadeOut.duration(260)} style={StyleSheet.absoluteFill}>
          <MapScreen contacts={contacts} focus={focus} onBack={() => setMap(false)} onOpenChat={onOpenChat} onProfile={onProfile} onMedia={onMedia} />
        </Reanimated.View>
      )}
      {choosing && <LocationSheet name={name} onShare={start} onClose={() => setChoosing(false)} />}
    </View>
  );
}

const styles = textSheet({
  fill: { flex: 1 },
  space: { flex: 1 },
  top: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', zIndex: 2 },
  // Entre les boutons du haut et la lumière, au milieu, comme sur la planche.
  middle: { position: 'absolute', left: 20, right: 20, alignItems: 'center', justifyContent: 'center' },
  unit: { marginTop: 14, fontSize: 20, lineHeight: 26, fontWeight: '600', color: L.ink, textAlign: 'center' },
  none: { alignItems: 'center', gap: 10 },
  noneTitle: { fontWeight: '500', letterSpacing: -1, color: L.ink, textAlign: 'center' },
  noneText: { fontSize: 15, lineHeight: 21, color: L.soft, textAlign: 'center' },
  ends: { position: 'absolute', left: 22, right: 22, flexDirection: 'row', justifyContent: 'space-between' },
  ring: { position: 'absolute', borderColor: fixed.light.ring },
  names: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between' },
  half: { maxWidth: '48%' },
  right: { alignItems: 'flex-end' },
  alignRight: { textAlign: 'right' },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: L.ink },
  city: { marginTop: 1, fontSize: 13, lineHeight: 18, color: L.soft },
  foot: { position: 'absolute', left: 20, right: 20 },
  caption: { marginBottom: 14, fontSize: 15, lineHeight: 21, color: L.soft, textAlign: 'center' },
});
