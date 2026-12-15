import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Reanimated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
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
import { createStyles, fixed, useColors } from '../theme';
import { GrainButton } from '../components/nebula';
import { IconButton, useInsets } from '../components/ui';
import { VinylCover } from '../components/gestures/Vinyl';
import { LikeBurst } from '../components/LikeAnimation';
import { relativeTime } from './home/listFormat';

type Props = { partner: Contact | null; onBack: () => void };

// Planche 11 : la carte suit le doigt, tourne de déplacement × 0,04°, et part au-delà de 35 % de la largeur.
const AWAY = 0.35;
const TILT = 0.04;
const FLING_V = 900;
const UNDER_Y = 22;
const UNDER_SCALE = 0.94;
const SENT_MS = 1600;
const MENU_MS = 4000;

function whenLabel(track: Track, now: number, name: string) {
  return isListeningNow(track, now) ? t('musique.ecouteMaintenant', { nom: name }) : t('musique.ecouteIlYa', { quand: relativeTime(track.at, now) });
}

function SongCard({ track, width, live, now, name, vinylDelay }: { track: Track; width: number; live: boolean; now: number; name: string; vinylDelay: number }) {
  const styles = useStyles();
  const cover = Math.round(width * 0.62);
  const peek = Math.round(cover * 0.28);
  return (
    <View style={[styles.card, { width }]}>
      {/* La pochette et son disque, centrés ensemble : le disque sort à droite sans décaler la pochette. */}
      <View style={[styles.coverRow, { paddingLeft: peek }]}>
        <VinylCover art={track.art} size={cover} live={live} peek={peek} radius={18} delay={vinylDelay} />
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>
        {track.title}
      </Text>
      <Text style={styles.cardArtist} numberOfLines={1}>
        {track.artist}
      </Text>
      <Text style={styles.cardWhen} numberOfLines={1}>
        {whenLabel(track, now, name)}
      </Text>
    </View>
  );
}

// « Ce qu'elle écoute » : ses derniers morceaux en pile de cartes. Un revers jette celle du dessus, la
// suivante monte et le fond prend les couleurs de sa pochette. Appui long : écouter ou lui dire que tu aimes.
export function MusicScreen({ partner, onBack }: Props) {
  const styles = useStyles();
  const colors = useColors();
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
  const cardWidth = Math.min(width - 48, 360);

  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const timer = setTimeout(() => setMenu(false), MENU_MS);
    return () => clearTimeout(timer);
  }, [menu]);
  const [liked, setLiked] = useState<string | null>(null);
  const [heart, setHeart] = useState(0);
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
    setMenu(false);
    if (!connected) connectSpotify().catch((e) => log.warn('spotify', e));
    else if (track?.url) Linking.openURL(track.url).catch((e) => log.warn('spotify', e));
  };
  const like = (track: Track | null) => {
    setMenu(false);
    if (!track || !partner) return;
    haptics.thud();
    setHeart(Date.now());
    setLiked(`${track.title}|${track.artist}`);
    chat.send(partner.publicKey, musicText(track, true));
  };
  const sendMine = () => {
    if (!mine || !partner) return;
    haptics.thud();
    setSentMine(true);
    chat.send(partner.publicKey, musicText(mine, false));
  };

  // La pile : x suit le doigt ; la carte de dessous monte d'autant.
  const x = useSharedValue(0);
  const pressed = useSharedValue(1);
  const next = () => {
    haptics.tick();
    setIndex((i) => (i + 1) % Math.max(1, count));
  };
  const pan = usePanGesture({
    enabled: count > 1,
    activeOffsetX: [-10, 10],
    failOffsetY: [-16, 16],
    onUpdate: (event) => {
      'worklet';
      x.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && (Math.abs(event.translationX) > cardWidth * AWAY || Math.abs(event.velocityX) > FLING_V)) {
        const dir = event.translationX + event.velocityX * 0.05 < 0 ? -1 : 1;
        x.set(
          withTiming(dir * width * 1.2, { duration: 220 }, (finished) => {
            if (!finished) return;
            scheduleOnRN(next);
            x.set(0);
          }),
        );
      } else x.set(spring(0, 'souple', event.velocityX));
    },
  });
  const topStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { rotate: `${x.get() * TILT}deg` }, { scale: pressed.get() }] }));
  const underStyle = useAnimatedStyle(() => {
    const k = Math.min(1, Math.abs(x.get()) / (cardWidth * AWAY));
    return { opacity: 0.7 + 0.3 * k, transform: [{ translateY: UNDER_Y * (1 - k) }, { scale: UNDER_SCALE + (1 - UNDER_SCALE) * k }] };
  });
  const openMenu = () => {
    haptics.action();
    pressed.set(withSequence(withTiming(0.96, { duration: 120 }), spring(1, 'rebond')));
    setMenu(true);
  };

  const likedShown = !!shown && liked === `${shown.title}|${shown.artist}`;

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      {/* Les couleurs de la pochette : elle-même, très floutée, en haut de la page, puis fondue dans le fond. */}
      {shown?.art && (
        <Reanimated.View key={shown.art} entering={FadeIn.duration(400)} exiting={FadeOut.duration(400)} style={styles.glow} pointerEvents="none">
          <Image source={{ uri: shown.art }} blurRadius={60} style={StyleSheet.absoluteFill} resizeMode="cover" />
        </Reanimated.View>
      )}
      <Svg pointerEvents="none" style={styles.glow} width="100%" height="100%">
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.background} stopOpacity={0.25} />
            <Stop offset="0.7" stopColor={colors.background} stopOpacity={0.85} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
      </Svg>

      <View style={styles.header}>
        <IconButton onPress={onBack} label={t('commun.retour')}>
          <ArrowLeft size={22} color={colors.text} strokeWidth={1.8} />
        </IconButton>
        <Text style={styles.title} numberOfLines={1}>
          {t('musique.pageTitre', { nom: name })}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {shown ? (
          <>
            <View style={styles.stack}>
              {below && (
                <Reanimated.View key={`under-${index}`} style={[styles.under, underStyle]} pointerEvents="none">
                  <SongCard track={below} width={cardWidth} live={false} now={now} name={name} vinylDelay={0} />
                </Reanimated.View>
              )}
              <GestureDetector gesture={pan}>
                <Reanimated.View key={`top-${index}`} entering={index === 0 ? enterUp(12, 320) : undefined} style={topStyle}>
                  <Pressable
                    onLongPress={openMenu}
                    delayLongPress={350}
                    onPress={() => setMenu(false)}
                    accessibilityRole="button"
                    accessibilityLabel={`${shown.title}, ${shown.artist}`}
                    accessibilityHint={t('musique.pileAide')}
                  >
                    <SongCard track={shown} width={cardWidth} live={live} now={now} name={name} vinylDelay={120} />
                  </Pressable>
                </Reanimated.View>
              </GestureDetector>
              {menu && (
                <Reanimated.View entering={ZoomIn.springify().damping(12)} exiting={FadeOut.duration(120)} style={styles.menu}>
                  <Pressable style={styles.menuItem} onPress={() => listen(shown)} accessibilityRole="button">
                    <Play size={16} color={fixed.white} fill={fixed.white} strokeWidth={1.5} />
                    <Text style={styles.menuLabel}>{t('musique.ecouterSpotify')}</Text>
                  </Pressable>
                  <View style={styles.menuRule} />
                  <Pressable style={styles.menuItem} onPress={() => like(shown)} accessibilityRole="button">
                    <Heart size={16} color={fixed.heart} fill={fixed.heart} strokeWidth={1.5} />
                    <Text style={styles.menuLabel}>{t('musique.direAime')}</Text>
                  </Pressable>
                </Reanimated.View>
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
                label={connected ? t('musique.ecouterSpotify') : t('musique.connecterCourt')}
                icon={<Play size={18} color={fixed.onGrainButton} fill={fixed.onGrainButton} strokeWidth={1.5} />}
                onPress={() => listen(shown)}
              />
              <View>
                <Pressable onPress={() => like(shown)} disabled={!partner} accessibilityRole="button" style={[styles.likeButton, likedShown && styles.likeButtonOn]}>
                  {likedShown ? (
                    <Reanimated.View key="ok" entering={ZoomIn.springify().damping(10)} style={styles.likeInner}>
                      <Check size={18} color={fixed.heart} strokeWidth={2.4} />
                      <Text style={[styles.likeLabel, styles.likeLabelOn]}>{t('musique.elleLeSaura', { nom: name })}</Text>
                    </Reanimated.View>
                  ) : (
                    <Reanimated.View key="ask" entering={FadeIn.duration(160)} style={styles.likeInner}>
                      <Heart size={18} color={fixed.heart} fill={fixed.heart} strokeWidth={1.5} />
                      <Text style={styles.likeLabel}>{t('musique.direAime')}</Text>
                    </Reanimated.View>
                  )}
                </Pressable>
                <LikeBurst token={heart} size={40} style={styles.burst} />
              </View>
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
            {!connected && <GrainButton label={t('musique.connecterCourt')} onPress={() => listen(null)} />}
          </Reanimated.View>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 560, opacity: 0.9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  title: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text },
  scroll: { paddingBottom: 48, alignItems: 'center' },
  stack: { marginTop: 8, alignItems: 'center' },
  under: { position: 'absolute', top: 0 },
  card: { alignItems: 'center', paddingTop: 24, paddingBottom: 22, paddingHorizontal: 20, borderRadius: 32, backgroundColor: fixed.cardSolid, boxShadow: `0px 18px 40px ${fixed.scrim}` },
  coverRow: { alignItems: 'center', marginBottom: 18 },
  cardTitle: { fontSize: 22, fontWeight: '800', color: fixed.white, textAlign: 'center', letterSpacing: -0.3 },
  cardArtist: { marginTop: 4, fontSize: 15, color: fixed.mutedLight, textAlign: 'center' },
  cardWhen: { marginTop: 10, fontSize: 12, color: fixed.mutedLight, opacity: 0.8 },
  menu: { position: 'absolute', bottom: -16, alignSelf: 'center', borderRadius: 18, backgroundColor: colors.elevated, paddingVertical: 4, boxShadow: `0px 12px 30px ${fixed.scrim}`, minWidth: 230 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, height: 46 },
  menuRule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginHorizontal: 12 },
  menuLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  dots: { flexDirection: 'row', gap: 6, marginTop: 34 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 18, backgroundColor: fixed.lilac },
  actions: { alignSelf: 'stretch', marginTop: 24, marginHorizontal: 24, gap: 12 },
  likeButton: { height: 52, borderRadius: 26, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  likeButtonOn: { backgroundColor: fixed.heartSoft },
  likeInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  likeLabel: { fontSize: 16, fontWeight: '600', color: colors.text },
  likeLabelOn: { color: fixed.heart },
  burst: { position: 'absolute', left: 0, right: 0, top: -10, bottom: 10 },
  mineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: colors.surface },
  mineArt: { width: 44, height: 44, borderRadius: 8, backgroundColor: fixed.cardSolid },
  mineLabel: { fontSize: 12, color: colors.textMuted },
  mineTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  empty: { marginTop: 80, marginHorizontal: 32, alignItems: 'center', gap: 20 },
  emptyText: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
}));
