import { useEffect, useState } from 'react';
import { GestureResponderEvent, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Reanimated, { FadeIn, type SharedValue, useAnimatedReaction, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Heart, Play } from 'lucide-react-native';

import { getContactProfile } from '../chat/database';
import { chat } from '../chat/manager';
import { fingerRect, showPopMenu } from '../components/popMenu';
import { useInsets, useNavigationBarHeight } from '../components/ui';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { ANGLE, FORCE, passing, pulse, sway, Y, type Light } from '../light/arcs';
import { LIGHT_EASE, Rise, useInFront, useLight, useLightScroll, useUnits } from '../light/page';
import { CoverGlow, EASE_CSS, Face, Idle, LightButton, LightHeader, PageDots, Round, SwapText } from '../light/parts';
import { log } from '../log';
import { musicText } from '../music/share';
import { connectSpotify, isListeningNow, sameTrack, type Track, trackPosition, useMusic, useSpotifyConnected } from '../music/spotify';
import { Contact } from '../storage';
import { fixed, motion, textSheet } from '../theme';
import { relativeTime } from './home/listFormat';

// Sa musique (planche « Une seule lumière ») : la pochette pivote à peine, l'onde ne bouge que là où le morceau en
// est, et le bouton du bas ouvre le même morceau pour l'écouter à deux. Ses derniers morceaux sont sous la
// pochette : on la glisse pour voir celui d'avant.
type Props = { partner: Contact | null; onBack: () => void };

const L = fixed.light;
const SIDE = 20;
const COVER = 264;
const AWAY = 0.35;
const TILT = 0.04;
const FLING_V = 900;
const SENT_MS = 1600;
const DUO = 28;

// --- La pochette ---

type Lift = { card: number; k: number };

// Une pochette de la pile. Elle garde sa vue du début à la fin : cachée dessous, elle monte quand celle du dessus
// s'en va, puis devient celle du dessus sans être recréée. Chacune a sa propre position.
function Cover({ card, top, swipe, lift, size, width, track, onNext, onMenu }: { card: number; top: boolean; swipe: boolean; lift: SharedValue<Lift>; size: number; width: number; track: Track; onNext: () => void; onMenu: (event: GestureResponderEvent) => void }) {
  const x = useSharedValue(0);
  useAnimatedReaction(
    () => (top ? Math.min(1, Math.abs(x.get()) / (width * AWAY)) : -1),
    (k) => {
      if (k >= 0) lift.set({ card, k });
    },
  );
  const pan = usePanGesture({
    enabled: top && swipe,
    activeOffsetX: [-10, 10],
    failOffsetY: [-16, 16],
    onUpdate: (event) => {
      'worklet';
      x.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && (Math.abs(event.translationX) > width * AWAY || Math.abs(event.velocityX) > FLING_V)) {
        const side = event.translationX + event.velocityX * 0.05 < 0 ? -1 : 1;
        x.set(
          withTiming(side * width * 1.2, { duration: 260, easing: LIGHT_EASE }, (finished) => {
            if (finished) scheduleOnRN(onNext);
          }),
        );
      } else x.set(withTiming(0, { duration: 320, easing: LIGHT_EASE }));
    },
  });
  const style = useAnimatedStyle(() => {
    if (top) return { opacity: 1, transform: [{ translateX: x.get() }, { rotate: `${x.get() * TILT}deg` }, { scale: 1 }] };
    const from = lift.get();
    const k = from.card === card - 1 ? from.k : 0;
    return { opacity: k, transform: [{ translateX: 0 }, { rotate: '0deg' }, { scale: 0.92 + 0.08 * k }] };
  });
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View collapsable={false} pointerEvents={top ? 'auto' : 'none'} style={[top ? styles.over : styles.under, style]}>
        <Pressable
          onLongPress={onMenu}
          delayLongPress={350}
          accessibilityElementsHidden={!top}
          importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
          accessibilityRole="button"
          accessibilityLabel={`${track.title}, ${track.artist}`}
          accessibilityHint={t('musique.pileAide')}
        >
          <Art art={track.art} size={size} />
        </Pressable>
      </Reanimated.View>
    </GestureDetector>
  );
}

function Art({ art, size }: { art: string | null; size: number }) {
  return (
    <Idle kind="tilt" style={[styles.art, { width: size, height: size }]}>
      {art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <CoverGlow />}
    </Idle>
  );
}

// --- L'onde ---

const BARS = 52;
const NEAR = 5;
const HEIGHTS = Array.from({ length: BARS }, (_, i) => 5 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 24);

function MovingBar({ index, near, on, k, clock }: { index: number; near: number; on: boolean; k: number; clock: SharedValue<number> }) {
  const move = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + (1 - near / NEAR) * 0.28 * Math.sin(clock.get() * 7 + index * 1.9) }] }));
  return <Reanimated.View style={[styles.bar, { height: HEIGHTS[index] * k, opacity: on ? 1 : 0.28 }, fadeBar, move]} />;
}

// at : là où en est le morceau, de 0 à 1 (null : on ne le sait pas, l'onde reste posée).
function Wave({ at, k, moving }: { at: number | null; k: number; moving: boolean }) {
  const clock = useSharedValue(0);
  const frame = useFrameCallback(({ timeSinceFirstFrame }) => clock.set(timeSinceFirstFrame / 1000), false);
  const alive = moving && at !== null && !motion.reduced;
  useEffect(() => {
    frame.setActive(alive);
    return () => frame.setActive(false);
  }, [alive, frame]);
  const head = at === null ? 0 : Math.ceil(at * BARS);
  return (
    <View style={[styles.wave, { height: 36 * k }]}>
      {HEIGHTS.map((height, i) => {
        const near = Math.abs(i - head + 0.5);
        const on = i < head;
        return alive && near < NEAR ? (
          <MovingBar key={i} index={i} near={near} on={on} k={k} clock={clock} />
        ) : (
          <Reanimated.View key={i} style={[styles.bar, { height: height * k, opacity: on ? 1 : 0.28 }, fadeBar]} />
        );
      })}
    </View>
  );
}

const fadeBar = { transitionProperty: 'opacity', transitionDuration: '200ms' } as const;
const time = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;

// Vos deux photos sur le bouton : elles se rejoignent quand vous écoutez le même morceau.
function Duo({ mine, theirs, joined }: { mine: { photo: string | null; name: string }; theirs: { photo: string | null; name: string }; joined: boolean }) {
  return (
    <View style={styles.duo}>
      <View style={styles.duoRing}>
        <Face uri={mine.photo} name={mine.name} size={DUO} />
      </View>
      <Reanimated.View style={[styles.duoRing, { marginLeft: joined ? -11 : 4 }, joinDuo]}>
        <Face uri={theirs.photo} name={theirs.name} size={DUO} />
      </Reanimated.View>
    </View>
  );
}
const joinDuo = { transitionProperty: 'marginLeft', transitionDuration: '500ms', transitionTimingFunction: EASE_CSS } as const;

export function MusicScreen({ partner, onBack }: Props) {
  const { top } = useInsets();
  const bottom = useNavigationBarHeight();
  const { width, k, u } = useUnits();
  const onScroll = useLightScroll();
  const inFront = useInFront();
  const { theirs, history, mine } = useMusic();
  const connected = useSpotifyConnected();
  const name = partner?.name ?? '';
  const me = chat.getMyProfile();

  const tracks = history?.length ? history : theirs ? [theirs] : [];
  const [index, setIndex] = useState(0);
  const count = tracks.length;
  // Le morceau en cours a l'avancée la plus fraîche : c'est lui qu'on montre en haut de la pile.
  const at = (place: number) => (count === 0 ? null : place % count === 0 && theirs ? theirs : tracks[place % count]);
  const shown = at(index);
  const below = count > 1 ? at(index + 1) : null;

  const [now, setNow] = useState(Date.now);
  const live = shown !== null && shown === theirs && isListeningNow(theirs, now);
  const playing = live && inFront && shown?.position !== undefined;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), playing ? 1000 : 30_000);
    return () => clearInterval(timer);
  }, [playing]);
  const position = shown && live ? trackPosition(shown, now) : null;
  const length = shown?.length ?? null;

  // Vous écoutez ensemble : le même morceau joue chez vous deux.
  const joined = live && !!mine && sameTrack(mine, shown) && isListeningNow(mine, now);

  const cover = COVER * k;
  const coverTop = top + 10 + 44 + 20;
  const y = u(coverTop + cover / 2);
  const light: Light = {
    arc: joined ? [0.5, y, -112, 0.12, 0.24, 0.42, 1.4, 1] : [0.5, y, -112, 0.12, 0.16, 0.3, 1.1, 0.75],
    idle: [...sway(ANGLE, 5, 14), ...sway(Y, 0.05, 9), ...pulse(FORCE, 0.2, 4.5)],
    glint: passing(7, 1),
  };
  useLight(light);

  const [liked, setLiked] = useState<string | null>(null);
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(false), SENT_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const [sentMine, setSentMine] = useState(false);
  useEffect(() => {
    if (!sentMine) return;
    const timer = setTimeout(() => setSentMine(false), SENT_MS);
    return () => clearTimeout(timer);
  }, [sentMine]);

  const connect = () => connectSpotify().catch((e) => log.warn('spotify', e));
  const listen = (track: Track | null) => {
    if (!connected) connect();
    else if (track?.url) Linking.openURL(track.url).catch((e) => log.warn('spotify', e));
  };
  const idOf = (track: Track) => `${track.title}|${track.artist}`;
  const like = (track: Track | null) => {
    if (!track || !partner || liked === idOf(track)) return;
    haptics.thud();
    setLiked(idOf(track));
    setSaid(true);
    chat.send(partner.publicKey, musicText(track, true));
  };
  const sendMine = () => {
    if (!mine || !partner || sentMine) return;
    setSentMine(true);
    chat.send(partner.publicKey, musicText(mine, false));
  };

  // La pochette du dessus dit à celle du dessous de monter (voir Cover).
  const lift = useSharedValue<Lift>({ card: 0, k: 0 });
  const next = () => {
    haptics.tick();
    setIndex((i) => i + 1);
  };
  // Appui long : le menu sort de la pochette, là où est le doigt.
  const openMenu = (event: GestureResponderEvent) => {
    haptics.action();
    const track = shown;
    showPopMenu(fingerRect(event), [
      { icon: Play, label: t('musique.ecouterSpotify'), onPress: () => listen(track) },
      ...(partner ? [{ icon: Heart, label: t('musique.direAime'), onPress: () => like(track) }] : []),
    ]);
  };

  const title = shown ? (live ? t('musique.ecoute', { nom: name }) : t('musique.aEcoute', { nom: name })) : t('musique.titre');
  const loved = !!shown && liked === idOf(shown);

  return (
    <View style={styles.screen}>
      <Reanimated.ScrollView onScroll={onScroll} overScrollMode="never" scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingTop: top + 10, paddingBottom: bottom + 24 }]}>
        <Rise>
          <LightHeader title={title} onBack={onBack} backLabel={t('commun.retour')} />
        </Rise>
        <Rise i={1} style={[styles.stack, { height: cover }]}>
          {shown ? (
            [shown, below].map(
              (track, place) =>
                track && <Cover key={index + place} card={index + place} top={place === 0} swipe={count > 1} lift={lift} size={cover} width={width} track={track} onNext={next} onMenu={openMenu} />,
            )
          ) : (
            <Art art={null} size={cover} />
          )}
        </Rise>
        {count > 1 && <PageDots count={count} at={index % count} />}

        {shown ? (
          <>
            <Rise i={2} style={[styles.head, { marginTop: 28 * k }]}>
              <View style={styles.flex}>
                <SwapText id={idOf(shown)} text={shown.title} style={styles.title} numberOfLines={2} />
                <SwapText id={said ? 'said' : idOf(shown)} text={said ? t('musique.elleLeSaura', { nom: name }) : shown.artist} style={styles.artist} numberOfLines={1} />
              </View>
              {partner && <Round icon="heart" size={44} label={t('musique.direAime')} active={loved} onPress={() => like(shown)} />}
            </Rise>
            <Rise i={3} style={styles.waveBox}>
              <Wave at={position !== null && length ? position / length : null} k={k} moving={playing} />
            </Rise>
            <Rise i={4} style={styles.times}>
              {position !== null && length ? (
                <>
                  <Text style={styles.time}>{time(position)}</Text>
                  <Text style={styles.time}>{time(length)}</Text>
                </>
              ) : (
                <Text style={styles.time}>{live ? t('musique.ecouteMaintenant', { nom: name }) : t('musique.ecouteIlYa', { quand: relativeTime(shown.at, now) })}</Text>
              )}
            </Rise>
          </>
        ) : (
          <Rise i={2} style={{ marginTop: 28 * k }}>
            <Text style={styles.empty}>{connected ? t('musique.rien', { nom: name }) : t('musique.connecter')}</Text>
          </Rise>
        )}

        <View style={styles.space} />
        <Rise i={5} style={styles.buttons}>
          {!connected ? (
            <LightButton label={t('lumiere.connecterSpotify')} icon="note" color="violet" onPress={connect} />
          ) : (
            shown?.url &&
            (live ? (
              <LightButton
                label={joined ? t('lumiere.vousEcoutez') : t('lumiere.ecouterEnsemble')}
                color="violet"
                before={<Duo mine={{ photo: me.photo, name: me.name || t('pense.toi') }} theirs={{ photo: partner ? getContactProfile(partner.publicKey).photo_uri : null, name }} joined={joined} />}
                onPress={() => listen(shown)}
              />
            ) : (
              <LightButton label={t('musique.ecouterSpotify')} icon="play" color="violet" onPress={() => listen(shown)} />
            ))
          )}
          {mine && partner && !joined && (
            <LightButton
              label={sentMine ? t('musique.envoye') : t('lumiere.envoyerMorceau', { titre: mine.title })}
              icon={sentMine ? 'check' : undefined}
              color={sentMine ? 'vert' : undefined}
              before={!sentMine && mine.art ? <Reanimated.Image entering={FadeIn} source={{ uri: mine.art }} style={styles.mineArt} /> : undefined}
              onPress={sendMine}
            />
          )}
        </Rise>
      </Reanimated.ScrollView>
    </View>
  );
}

const styles = textSheet({
  // Transparent : la lumière de l'app passe derrière.
  screen: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  content: { flexGrow: 1, paddingHorizontal: SIDE },
  stack: { marginTop: 20, alignItems: 'center' },
  over: { zIndex: 1 },
  under: { position: 'absolute', top: 0, zIndex: 0 },
  art: { borderRadius: 26, overflow: 'hidden', backgroundColor: L.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 25, lineHeight: 29, fontWeight: '600', letterSpacing: -0.6, color: L.ink },
  artist: { marginTop: 1, fontSize: 16, lineHeight: 22, color: L.soft },
  waveBox: { marginTop: 22, paddingVertical: 6 },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: 3, borderRadius: 2, backgroundColor: L.ink },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontSize: 14, lineHeight: 19, color: L.soft, fontVariant: ['tabular-nums'] },
  empty: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: L.ink, textAlign: 'center' },
  space: { flex: 1, minHeight: 24 },
  buttons: { gap: 10 },
  duo: { flexDirection: 'row' },
  duoRing: { borderRadius: DUO / 2 + 2, borderWidth: 2, margin: -2, borderColor: L.duo },
  mineArt: { width: 28, height: 28, borderRadius: 8 },
});
