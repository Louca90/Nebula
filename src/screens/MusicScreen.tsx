import { useEffect, useState } from 'react';
import { GestureResponderEvent, Image, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { fingerRect, showPopMenu } from '../components/popMenu';
import Reanimated, { FadeIn, FadeOut, type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ArrowLeft, Check, Heart, Play, Send } from 'lucide-react-native';

import { chat } from '../chat/manager';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { enterUp, spring } from '../motion';
import { log } from '../log';
import { connectSpotify, isListeningNow, type Track, useMusic, useSpotifyConnected } from '../music/spotify';
import { musicText } from '../music/share';
import { Contact } from '../storage';
import { createStyles, fixed } from '../theme';
import { GrainButton, GrainOverlay } from '../components/nebula';
import { IconButton, useInsets } from '../components/ui';
import { VinylCover } from '../components/gestures/Vinyl';
import { relativeTime } from './home/listFormat';
import { LiquidFill } from '../components/liquid';

type Props = { partner: Contact | null; onBack: () => void };

// Planche 11 : la carte suit le doigt, tourne de déplacement × 0,04°, et part au-delà de 35 % de la largeur.
const AWAY = 0.35;
const TILT = 0.04;
const FLING_V = 900;
const UNDER_Y = 22;
const UNDER_SCALE = 0.94;
const SENT_MS = 1600;

function whenLabel(track: Track, now: number, name: string) {
  return isListeningNow(track, now) ? t('musique.ecouteMaintenant', { nom: name }) : t('musique.ecouteIlYa', { quand: relativeTime(track.at, now) });
}

function SongCard({ track, width, live, now, name, vinylDelay, bare }: { track: Track; width: number; live: boolean; now: number; name: string; vinylDelay: number; bare?: boolean }) {
  const styles = useStyles();
  const cover = Math.round(width * 0.74);
  const peek = Math.round(cover * 0.2);
  return (
    <View style={[styles.card, { width }]}>
      {/* La pochette et son disque, centrés ensemble : le disque sort à droite sans décaler la pochette. */}
      <View style={[styles.coverRow, { paddingLeft: peek }]}>
        <View style={styles.coverShadow}>
          <VinylCover art={track.art} size={cover} live={live} peek={peek} radius={20} delay={vinylDelay} />
        </View>
      </View>
      {bare ? null : (
        <Reanimated.View entering={FadeIn.duration(180)} style={styles.cardTexts}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {track.title}
          </Text>
          <Text style={styles.cardArtist} numberOfLines={1}>
            {track.artist}
          </Text>
          <Text style={styles.cardWhen} numberOfLines={1}>
            {whenLabel(track, now, name)}
          </Text>
        </Reanimated.View>
      )}
    </View>
  );
}

// « Lui dire que tu aimes » : le bouton ne bouge pas. Le cœur bat une fois (1 → 1,3 → 1, Rebond) et une
// onde rose part de lui, le fond se teinte de rose et le texte devient « … le saura » en fondu, puis revient.
function LikeButton({ liked, disabled, name, onPress }: { liked: boolean; disabled: boolean; name: string; onPress: () => void }) {
  const styles = useStyles();
  const on = useSharedValue(liked ? 1 : 0);
  const beat = useSharedValue(1);
  const wave = useSharedValue(0);
  const press = useSharedValue(1);
  useEffect(() => {
    on.set(withTiming(liked ? 1 : 0, { duration: 260 }));
    if (liked) {
      beat.set(withSequence(withTiming(1.3, { duration: 120 }), spring(1, 'rebond')));
      wave.set(0);
      wave.set(withTiming(1, { duration: 520 }));
    }
  }, [liked, on, beat, wave]);
  const tint = useAnimatedStyle(() => ({ opacity: on.get() }));
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: beat.get() }] }));
  const waveStyle = useAnimatedStyle(() => ({ opacity: wave.get() > 0 && wave.get() < 1 ? 0.5 * (1 - wave.get()) : 0, transform: [{ scale: 1 + 1.4 * wave.get() }] }));
  const ask = useAnimatedStyle(() => ({ opacity: 1 - on.get(), transform: [{ translateY: -6 * on.get() }] }));
  const done = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ translateY: 6 * (1 - on.get()) }] }));
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => press.set(spring(0.97, 'vif'))}
      onPressOut={() => press.set(spring(1, 'doux'))}
      accessibilityRole="button"
      accessibilityLabel={liked ? t('musique.elleLeSaura', { nom: name }) : t('musique.direAime')}
    >
      <Reanimated.View style={[styles.likeButton, pressStyle]}>
        <GrainOverlay opacity={0.25} />
        <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.likeTint, tint]}>
          {liked && <LiquidFill sheen seed={11} />}
        </Reanimated.View>
        <View style={styles.likeInner}>
          <View style={styles.likeHeart}>
            <Reanimated.View style={[styles.likeWave, waveStyle]} />
            <Reanimated.View style={heartStyle}>
              <Heart size={18} color={fixed.heart} fill={fixed.heart} strokeWidth={1.5} />
            </Reanimated.View>
          </View>
          <View>
            <Reanimated.Text style={[styles.likeLabel, ask]}>{t('musique.direAime')}</Reanimated.Text>
            <Reanimated.Text style={[styles.likeLabel, styles.likeLabelOn, styles.likeLabelOver, done]} numberOfLines={1}>
              {t('musique.elleLeSaura', { nom: name })}
            </Reanimated.Text>
          </View>
        </View>
      </Reanimated.View>
    </Pressable>
  );
}

type Lift = { card: number; k: number };

// Une carte de la pile. Elle garde sa vue du début à la fin : en dessous, elle monte quand celle du dessus
// s'en va, puis devient elle-même celle du dessus sans être recréée. Chacune a sa propre position : celle
// qui part reste hors de l'écran jusqu'à disparaître. Avant, une seule position servait aux deux, et la
// remettre à zéro ramenait l'ancienne pochette au centre un instant.
function PileCard({ card, top, first, swipe, lift, width, away, track, live, now, name, onNext, onMenu }: { card: number; top: boolean; first: boolean; swipe: boolean; lift: SharedValue<Lift>; width: number; away: number; track: Track; live: boolean; now: number; name: string; onNext: () => void; onMenu: (event: GestureResponderEvent) => void }) {
  const styles = useStyles();
  const x = useSharedValue(0);
  const pressed = useSharedValue(1);
  // De combien la carte du dessous est montée (0 à 1) : lu par la suivante seulement (card + 1).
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
        const dir = event.translationX + event.velocityX * 0.05 < 0 ? -1 : 1;
        x.set(
          withTiming(dir * away, { duration: 220 }, (finished) => {
            if (finished) scheduleOnRN(onNext);
          }),
        );
      } else x.set(spring(0, 'souple', event.velocityX));
    },
  });
  const style = useAnimatedStyle(() => {
    if (top) return { opacity: 1, transform: [{ translateX: x.get() }, { translateY: 0 }, { rotate: `${x.get() * TILT}deg` }, { scale: pressed.get() }] };
    const from = lift.get();
    const k = from.card === card - 1 ? from.k : 0;
    return { opacity: 0.7 + 0.3 * k, transform: [{ translateX: 0 }, { translateY: UNDER_Y * (1 - k) }, { rotate: '0deg' }, { scale: UNDER_SCALE + (1 - UNDER_SCALE) * k }] };
  });
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View entering={first ? enterUp(12, 320) : undefined} collapsable={false} pointerEvents={top ? 'auto' : 'none'} style={[top ? styles.over : styles.under, style]}>
        <Pressable
          onLongPress={(event) => {
            pressed.set(withSequence(withTiming(0.96, { duration: 120 }), spring(1, 'rebond')));
            onMenu(event);
          }}
          delayLongPress={350}
          accessibilityElementsHidden={!top}
          importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
          accessibilityRole="button"
          accessibilityLabel={`${track.title}, ${track.artist}`}
          accessibilityHint={t('musique.pileAide')}
        >
          <SongCard track={track} width={width} live={live} now={now} name={name} vinylDelay={top ? 120 : 0} bare={!top} />
        </Pressable>
      </Reanimated.View>
    </GestureDetector>
  );
}

// « Ce qu'elle écoute » : ses derniers morceaux en pile de cartes. Un revers jette celle du dessus, la
// suivante monte et le fond prend les couleurs de sa pochette. Appui long : écouter ou lui dire que tu aimes.
export function MusicScreen({ partner, onBack }: Props) {
  const styles = useStyles();
  const { top } = useInsets();
  const { width } = useWindowDimensions();
  const { theirs, history, mine } = useMusic();
  const connected = useSpotifyConnected();
  const name = partner?.name ?? '';
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const tracks = history?.length ? history : theirs ? [theirs] : [];
  const [index, setIndex] = useState(0);
  const count = tracks.length;
  const shown = count ? tracks[index % count] : null;
  const below = count > 1 ? tracks[(index + 1) % count] : null;
  const live = index % Math.max(1, count) === 0 && isListeningNow(theirs, now);
  const cardWidth = Math.min(width - 32, 380);

  const [liked, setLiked] = useState<string | null>(null);
  const [sentMine, setSentMine] = useState(false);
  useEffect(() => {
    if (!liked) return;
    const timer = setTimeout(() => setLiked(null), SENT_MS);
    return () => clearTimeout(timer);
  }, [liked]);
  useEffect(() => {
    if (!sentMine) return;
    const timer = setTimeout(() => setSentMine(false), SENT_MS);
    return () => clearTimeout(timer);
  }, [sentMine]);

  const listen = (track: Track | null) => {
    if (!connected) connectSpotify().catch((e) => log.warn('spotify', e));
    else if (track?.url) Linking.openURL(track.url).catch((e) => log.warn('spotify', e));
  };
  const like = (track: Track | null) => {
    if (!track || !partner) return;
    haptics.thud();
    setLiked(`${track.title}|${track.artist}`);
    chat.send(partner.publicKey, musicText(track, true));
  };
  const sendMine = () => {
    if (!mine || !partner) return;
    haptics.thud();
    setSentMine(true);
    chat.send(partner.publicKey, musicText(mine, false));
  };

  // La pile : la carte du dessus dit à celle du dessous de monter (voir PileCard).
  const lift = useSharedValue({ card: 0, k: 0 });
  const next = () => {
    haptics.tick();
    setIndex((i) => i + 1);
  };
  // Appui long : le menu sort de la pochette, là où est le doigt (planche « Interactions »), et s'étire.
  const openMenu = (event: GestureResponderEvent) => {
    haptics.action();
    const track = shown;
    showPopMenu(fingerRect(event), [
      { icon: Play, label: t('musique.ecouterSpotify'), onPress: () => listen(track) },
      ...(partner ? [{ icon: Heart, label: t('musique.direAime'), onPress: () => like(track) }] : []),
    ]);
  };

  const likedShown = !!shown && liked === `${shown.title}|${shown.artist}`;

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      {/* Les couleurs de la pochette : elle-même, très floutée, sur toute la page, assombrie vers le bas. */}
      {shown?.art && (
        <Reanimated.View key={shown.art} entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={styles.glow} pointerEvents="none">
          <Image source={{ uri: shown.art }} blurRadius={80} style={styles.glowImage} resizeMode="cover" />
        </Reanimated.View>
      )}
      <View pointerEvents="none" style={styles.glow}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={fixed.musicShade} stopOpacity={0.35} />
              <Stop offset="0.45" stopColor={fixed.musicShade} stopOpacity={0.6} />
              <Stop offset="1" stopColor={fixed.musicShade} stopOpacity={0.94} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
        </Svg>
      </View>

      <View style={styles.header}>
        <IconButton onPress={onBack} label={t('commun.retour')}>
          <ArrowLeft size={22} color={fixed.white} strokeWidth={1.8} />
        </IconButton>
        <Text style={styles.title} numberOfLines={1}>
          {t('musique.pageTitre', { nom: name })}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {shown ? (
          <>
            <View style={styles.stack}>
              {[shown, below].map(
                (track, place) =>
                  track && (
                    <PileCard
                      key={index + place}
                      card={index + place}
                      top={place === 0}
                      first={index + place === 0}
                      swipe={count > 1}
                      lift={lift}
                      width={cardWidth}
                      away={width * 1.2}
                      track={track}
                      live={place === 0 && live}
                      now={now}
                      name={name}
                      onNext={next}
                      onMenu={openMenu}
                    />
                  ),
              )}
            </View>
            {count > 1 && (
              <View style={styles.dots}>
                {tracks.map((track, i) => (
                  <View key={`${track.title}|${track.artist}`} style={[styles.dot, i === index % count && styles.dotOn]} />
                ))}
              </View>
            )}

            <View style={styles.actions}>
              <GrainButton
                variant="liquid"
                label={connected ? t('musique.ecouterSpotify') : t('musique.connecterCourt')}
                icon={<Play size={18} color={fixed.white} fill={fixed.white} strokeWidth={1.5} />}
                onPress={() => listen(shown)}
              />
              <LikeButton liked={likedShown} disabled={!partner} name={name} onPress={() => like(shown)} />
              {mine && partner && (
                <Pressable onPress={sendMine} accessibilityRole="button" style={styles.mineRow}>
                  <Image source={mine.art ? { uri: mine.art } : undefined} style={styles.mineArt} />
                  <View style={styles.flex}>
                    <Text style={styles.mineLabel}>{sentMine ? t('musique.envoye') : t('musique.envoyerMien')}</Text>
                    <Text style={styles.mineTitle} numberOfLines={1}>
                      {mine.title} · {mine.artist}
                    </Text>
                  </View>
                  {sentMine ? <Check size={18} color={fixed.lilac} strokeWidth={2.4} /> : <Send size={18} color={fixed.lilac} strokeWidth={2} />}
                </Pressable>
              )}
            </View>
          </>
        ) : (
          <Reanimated.View entering={enterUp(12, 300)} style={styles.empty}>
            <Text style={styles.emptyText}>{connected ? t('musique.rien', { nom: name }) : t('musique.connecter')}</Text>
            {!connected && <GrainButton variant="liquid" label={t('musique.connecterCourt')} onPress={() => listen(null)} />}
          </Reanimated.View>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: fixed.musicShade },
  flex: { flex: 1 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  glowImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transform: [{ scale: 1.3 }] },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  title: { flex: 1, fontSize: 17, fontWeight: '600', color: fixed.white },
  scroll: { paddingBottom: 48, alignItems: 'center' },
  stack: { marginTop: 8, alignItems: 'center' },
  over: { zIndex: 1 },
  under: { position: 'absolute', top: 0, zIndex: 0 },
  card: { alignItems: 'center', paddingTop: 12, paddingHorizontal: 8 },
  coverRow: { alignItems: 'center', marginBottom: 26 },
  coverShadow: { borderRadius: 20, boxShadow: `0px 24px 48px ${fixed.scrim}` },
  cardTexts: { alignSelf: 'stretch', alignItems: 'center' },
  cardTitle: { fontSize: 24, fontWeight: '800', color: fixed.white, textAlign: 'center', letterSpacing: -0.4, lineHeight: 29 },
  cardArtist: { marginTop: 4, fontSize: 15, color: fixed.mutedLight, textAlign: 'center' },
  cardWhen: { marginTop: 10, fontSize: 12, color: fixed.mutedLight, opacity: 0.8 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 22 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: fixed.frostEdge },
  dotOn: { width: 18, backgroundColor: fixed.lilac },
  actions: { alignSelf: 'stretch', marginTop: 28, marginHorizontal: 24, gap: 12 },
  likeButton: {
    height: 52,
    borderRadius: 26,
    backgroundColor: fixed.frost,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: fixed.frostEdge,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  likeTint: { borderRadius: 26, overflow: 'hidden', backgroundColor: fixed.heartSoft },
  likeHeart: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  likeWave: { position: 'absolute', width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: fixed.heart },
  likeLabelOver: { position: 'absolute', left: 0, right: 0, top: 0 },
  likeInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  likeLabel: { fontSize: 16, fontWeight: '600', color: fixed.white },
  likeLabelOn: { color: fixed.white, textShadowColor: fixed.liquidText, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  mineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 20, backgroundColor: fixed.frost, borderWidth: StyleSheet.hairlineWidth, borderColor: fixed.frostEdge },
  mineArt: { width: 44, height: 44, borderRadius: 8, backgroundColor: fixed.cardSolid },
  mineLabel: { fontSize: 12, color: fixed.mutedLight },
  mineTitle: { fontSize: 15, fontWeight: '600', color: fixed.white },
  empty: { marginTop: 80, marginHorizontal: 32, alignItems: 'center', gap: 20 },
  emptyText: { fontSize: 15, color: fixed.mutedLight, textAlign: 'center' },
}));
