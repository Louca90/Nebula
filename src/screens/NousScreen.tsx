import { ComponentRef, ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, PermissionsAndroid, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';

import { chat } from '../chat/manager';
import { acceptedPairingFrom, describeMessage, getContactProfile, getConversationSettings, getMutedKinds, getLastMessage, getLocationMessages, getMediaMessages, getPendingRequests, getUnreadCounts, Message, PairingRequest } from '../chat/database';
import { lastKnownLocation } from '../../modules/pear-native';
import { distanceKm, formatDistance, isSharing, LOCATION_DURATIONS, parseLocationText } from '../chat/location';
import { cycleOwner, cycleSummary, useCycle } from '../couple/cycle';
import { MoodId, MOODS, useMoods } from '../couple/mood';
import { lastMoodReset, moodSheetRequests, subscribeMoodSheet, takeMoodSheetRequest } from '../couple/moodAsk';
import { MoodIcon } from '../components/MoodIcon';
import { MoodWheel } from '../components/gestures/MoodWheel';
import { usePressScale } from '../components/gestures/press';
import { RollingText } from '../components/gestures/RollingText';
import { VinylCover } from '../components/gestures/Vinyl';
import { clampCenter, wheelIndex } from '../couple/moodWheel';
import { PositionRail } from '../components/gestures/PositionRail';
import { QuickReplies } from '../components/gestures/QuickReplies';
import { ReactionArc } from '../components/gestures/ReactionArc';
import { arcIndex, arcOffsets } from '../components/gestures/arc';
import { LIKE } from './chat/constants';
import { openFrom } from '../navigation/pageOrigin';
import { railStop } from '../components/gestures/rail';
import { Camera, ChevronRight, Reply, Droplet, EyeOff, MapPin, MessageCircle, Music, Navigation, Phone, Plus } from 'lucide-react-native';
import { connectSpotify, isListeningNow, spotifyAvailable, useMusic, useSpotifyConnected } from '../music/spotify';
import { Equalizer } from '../components/Equalizer';
import { Sheet } from '../components/Sheet';
import { haptics } from '../haptics';
import { log } from '../log';
import type { PairMode } from '../components/PairSheet';
import { useMediaPreview } from '../chat/media';
import { useBottomBarSpace } from '../components/BottomBar';
import { Lily } from '../components/Lily';
import { Card, GrainButton } from '../components/nebula';
import { OnlineRing, useRingArrival } from '../components/OnlineRing';
import { Avatar, useInsets } from '../components/ui';
import { PressGlow, PressWake, usePressLight } from '../components/pressLight';
import { callFrom, peekFrom } from '../components/popMenu';
import { useFollow } from '../components/follow';
import { LiquidFill } from '../components/liquid';
import { HoldRing } from './chat/components/HoldRing';
import { ephemeralLabel } from './chat/format';
import { dateLocale, t } from '../i18n';
import { enterUp, spring } from '../motion';
import { Contact } from '../storage';
import { useScrollTopOnReselect } from '../navigation/tabReselect';
import { createStyles, fixed, useColors } from '../theme';
import { relativeTime } from './home/listFormat';
import { daysUntil, useNextDate } from '../couple/dates';
import { useThoughtsToday } from '../couple/thoughts';
import { BackgroundCard } from './nous/BackgroundCard';
import { getDisplayName } from '../chat/displayName';
import { PageBackdrop } from '../components/PageBackdrop';
import { useRecentBlur } from '../chat/recentBlur';
import { useHiddenMedia } from '../chat/hiddenMedia';
import { loadViewerMedia, MediaViewer, Viewing } from './chat/components/MediaViewer';

// Onglet Nous : la planche « Elvira · Accueil ». Sa photo, son état, la conversation, Pense à toi,
// le compte à rebours et les médias partagés, sur le fond Horizon.
type Props = {
  contacts: Contact[];
  // reply : la carte du dernier message a été glissée vers la droite (répondre à son dernier message).
  onOpenChat: (contact: Contact, reply?: boolean) => void;
  onProfile: (contact: Contact) => void;
  // La fiche sortie de la photo : chercher dans la conversation.
  onSearch: (contact: Contact) => void;
  onMedia: (contact: Contact) => void;
  onPense: (contact: Contact) => void;
  onDates: () => void;
  onCycle: () => void;
  onMusic: () => void;
  onMap: (contact: Contact) => void;
  // seconds : durée choisie sur le rail (appui long) ; sans, la feuille de choix s'ouvre.
  onShareLocation: (contact: Contact, seconds?: number) => void;
  onCamera: (contact: Contact) => void;
  onPair: (mode: PairMode) => void;
  onRequests: () => void;
};

const REFRESH_MS = 900;
const AVATAR = 72;
const CARD_REPLY = 96;
const CARD_AWAY = 480;
// Un appui long ne doit jamais ouvrir la conversation au lâcher : c'est l'arc de réactions qui le prend.
const HOLD_NOTHING = () => {};
// Les réactions de l'arc (appui long sur la carte du dernier message).
const ARC_EMOJIS = ['❤️', '😂', '😮', '😢'] as const;
const ARC_POINTS = arcOffsets(ARC_EMOJIS.length);
// Les trois crans du rail Position : 15 min, 1 h, 8 h (les durées de la feuille de partage).
const RAIL_SECONDS = LOCATION_DURATIONS.slice(0, 3);
const RAIL_LABELS = [t('position.min15'), t('position.h1'), t('position.h8')];
const MEDIA_COUNT = 4;
// Maintien d'une action ronde : l'anneau attend un instant (simple appui) puis se remplit.
const HOLD_START_MS = 140;
const QUICK_HOLD_MS = 700;
type ViewRef = ComponentRef<typeof View>;

// L'heure du dernier message aujourd'hui (« 19:02 »), « hier », puis « il y a 3 j » ou la date.
function when(at: number, now: number) {
  const date = new Date(at);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const yesterday = new Date(now - 24 * 3600 * 1000);
  if (date.toDateString() === yesterday.toDateString()) return t('nous.hier');
  return relativeTime(at, now);
}

// Le lys plein, en petit : l'icône des planches (logo, carte Pense à toi).
function StaticLily({ size, color }: { size: number; color: string }) {
  const open = useSharedValue(1);
  return <Lily size={size} color={color} open={open} />;
}

// Une miniature de la carte des médias partagés. blurred : « Flouter les médias récents » (le flou part
// en ouvrant ce média ou toute la galerie). Un appui ouvre ce média, mesuré pour s'agrandir depuis sa place.
function MediaTile({ message, onPress, index, blurred }: { message: Message; onPress: (view: ViewRef | null) => void; index: number; blurred: boolean }) {
  const styles = useStyles();
  const poster = useMediaPreview(message);
  const view = useRef<ViewRef>(null);
  return (
    <Reanimated.View entering={enterUp(8, 260, index * 30)} style={styles.tileWrap}>
      <Pressable ref={view} onPress={() => onPress(view.current)} style={styles.tile} accessibilityRole="button" accessibilityLabel={describeMessage(message)}>
        {poster && <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={blurred ? 28 : 0} />}
        {blurred && (
          <View pointerEvents="none" style={styles.tileVeil}>
            <EyeOff size={18} color={fixed.white} strokeWidth={1.8} />
          </View>
        )}
      </Pressable>
    </Reanimated.View>
  );
}

// Pas encore liés : comment faire, en trois étapes, et les deux boutons de la feuille QR (Scanner son
// code en Grain, Montrer mon code en Fumé). Une demande reçue s'affiche en haut, prête à être acceptée.
function PairInvite({ pending, request, onPair, onRequests }: { pending: boolean; request: PairingRequest | null; onPair: (mode: PairMode) => void; onRequests: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const steps = [t('nous.etape1'), t('nous.etape2'), t('nous.etape3')];
  return (
    <View style={styles.invite}>
      {request && (
        <Reanimated.View entering={enterUp(10, 300)} style={styles.requestWrap}>
          <Card style={styles.request}>
            <Text style={styles.requestTitle}>{t('nous.demandeRecue', { nom: request.name || t('app.contact') })}</Text>
            <Text style={styles.requestText}>{t('nous.demandeAide')}</Text>
            <GrainButton variant="liquid" label={t('nous.voirDemande')} onPress={onRequests} />
          </Card>
        </Reanimated.View>
      )}
      <StaticLily size={64} color={colors.text} />
      <Text style={styles.inviteTitle}>{pending ? t('nous.enAttente') : t('nous.lierTitre')}</Text>
      {pending ? (
        <Text style={styles.inviteText}>{t('nous.enAttenteAide')}</Text>
      ) : (
        <>
          <View style={styles.steps}>
            {steps.map((step, index) => (
              <Reanimated.View key={step} entering={enterUp(8, 260, 120 + index * 60)} style={styles.step}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>{index + 1}</Text>
                </View>
                <Text style={styles.stepText}>{step}</Text>
              </Reanimated.View>
            ))}
          </View>
          <View style={styles.inviteButtons}>
            <GrainButton variant="liquid" label={t('nous.scanner')} onPress={() => onPair('scan')} />
            <GrainButton label={t('nous.montrer')} variant="smoke" onPress={() => onPair('code')} />
          </View>
        </>
      )}
    </View>
  );
}

export function NousScreen({ contacts, onOpenChat, onProfile, onSearch, onMedia, onPense, onDates, onCycle, onMusic, onMap, onShareLocation, onCamera, onPair, onRequests }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { top } = useInsets();
  const barSpace = useBottomBarSpace();
  useSyncExternalStore(chat.subscribe, chat.getVersion);
  // Rien que vous deux : la première personne liée (une demande en attente sinon).
  const partner = contacts.find((contact) => !contact.pending) ?? contacts[0] ?? null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const nextDate = useNextDate();
  const thoughts = useThoughtsToday();
  const arriving = useRingArrival();
  const cycle = useCycle();
  const moods = useMoods();
  const music = useMusic();
  const [moodOpen, setMoodOpen] = useState(false);
  // Médias récents : celui ouvert dans la visionneuse. Avec le flou, seule sa miniature est nette, le
  // temps qu'il reste ouvert ; refermé, il redevient flou.
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const blurRecent = useRecentBlur();
  // Les médias masqués de la galerie ne reviennent pas dans la carte.
  const hiddenMedia = useHiddenMedia();
  // Appui sur la question du matin : le choix de l'humeur s'ouvre.
  const moodRequests = useSyncExternalStore(subscribeMoodSheet, moodSheetRequests);
  useEffect(() => {
    if (takeMoodSheetRequest()) setMoodOpen(true);
  }, [moodRequests]);
  // Ma position, pour la carte Distance : seulement si la localisation est autorisée.
  const [located, setLocated] = useState(false);
  useEffect(() => {
    PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION)
      .then(setLocated)
      .catch((e) => log.warn('distance', e));
  }, [now]);

  // Planche 08 : appui long sur la ligne Humeur, la roue sort autour du doigt ; glisser choisit, lâcher
  // envoie, lâcher au centre annule. L'appui simple ouvre toujours la liste des humeurs.
  const root = useRef<ViewRef>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollTopOnReselect('home', scrollRef);
  // Planche 01 : tirer l'accueil vers le bas redemande sa musique et relit tout ; le rond tourne en lilas.
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    haptics.tick();
    setRefreshing(true);
    chat.askMusic();
    setNow(Date.now());
    setTimeout(() => setRefreshing(false), REFRESH_MS);
  };
  const [wheel, setWheel] = useState<{ x: number; y: number } | null>(null);
  const [hovered, setHovered] = useState<MoodId | null>(null);
  const hoveredRef = useRef<MoodId | null>(null);
  const wheelUsedAt = useRef(0);
  const pickMoodRef = useRef<(mood: MoodId) => void>(() => {});
  const messagePress = usePressScale(0.97);
  // Sous le doigt, le fond de la carte s'éveille et le bouton rond s'allume (planche « Interactions »).
  const cardLight = usePressLight();
  const photoRef = useRef<ViewRef>(null);
  const cardRef = useRef<ViewRef>(null);
  // Planche 03 : glisser la carte du dernier message vers la droite pour lui répondre. La carte suit
  // le doigt, une flèche grandit derrière ; passé le seuil, un tic, et au lâcher la conversation
  // s'ouvre prête à répondre.
  const cardSwipe = useSharedValue(0);
  const cardArmed = useSharedValue(false);
  const cardLeaving = useSharedValue(false);
  const replyRef = useRef<() => void>(() => {});
  const tick = () => haptics.tick();
  const replyNow = () => {
    replyRef.current();
    // La carte est partie à droite : elle revient à sa place une fois la conversation ouverte.
    setTimeout(() => cardSwipe.set(0), 600);
  };
  const cardGesture = usePanGesture({
    activeOffsetX: [-10000, 10],
    failOffsetY: [-20, 20],
    onUpdate: (event) => {
      'worklet';
      // La carte suit le doigt 1:1 sur toute la largeur (avant, elle freinait fort passé le seuil et
      // paraissait bloquée à mi-chemin).
      const distance = Math.max(0, event.translationX);
      cardSwipe.set(distance);
      const reached = distance >= CARD_REPLY;
      if (reached !== cardArmed.get()) {
        cardArmed.set(reached);
        if (reached) scheduleOnRN(tick);
      }
    },
    onDeactivate: (event) => {
      'worklet';
      // Seuil franchi (ou lancer franc vers la droite) : la carte file hors de l'écran avec l'élan du
      // doigt, puis la conversation s'ouvre.
      if (!event.canceled && (cardArmed.get() || (event.velocityX > 800 && event.translationX > 40))) {
        cardLeaving.set(true);
        cardSwipe.set(withTiming(CARD_AWAY, { duration: 160 }, (finished) => {
          if (finished) scheduleOnRN(replyNow);
        }));
      }
    },
    onFinalize: () => {
      'worklet';
      cardArmed.set(false);
      if (cardLeaving.get()) {
        cardLeaving.set(false);
        return;
      }
      cardSwipe.set(spring(0, 'souple', 0));
    },
  });
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: cardSwipe.get() }] }));
  const arrowStyle = useAnimatedStyle(() => {
    const amount = interpolate(cardSwipe.get(), [12, CARD_REPLY], [0, 1], 'clamp');
    return { opacity: amount, transform: [{ scale: 0.4 + 0.6 * amount }] };
  });
  const wheelGesture = usePanGesture({
    activateAfterLongPress: 220,
    runOnJS: true,
    onActivate: (event) => {
      haptics.action();
      wheelUsedAt.current = Date.now();
      const { absoluteX, absoluteY } = event;
      root.current?.measureInWindow((x, y, width, height) => {
        setWheel({ x: clampCenter(absoluteX - x, width), y: clampCenter(absoluteY - y, height) });
      });
    },
    onUpdate: (event) => {
      const index = wheelIndex(event.translationX, event.translationY, MOODS.length);
      const mood = index === null ? null : MOODS[index];
      if (mood === hoveredRef.current) return;
      hoveredRef.current = mood;
      setHovered(mood);
      if (mood) haptics.tick();
    },
    onDeactivate: (event) => {
      const mood = hoveredRef.current;
      if (mood && !event.canceled) pickMoodRef.current(mood);
    },
    onFinalize: () => {
      wheelUsedAt.current = Date.now();
      hoveredRef.current = null;
      setHovered(null);
      setWheel(null);
    },
  });
  // Planche 06 : appui long sur Position, le rail des durées sort ; glisser vers le haut choisit,
  // lâcher sur un cran partage tout de suite, lâcher sur le bouton annule.
  const [rail, setRail] = useState<{ x: number; y: number } | null>(null);
  const [railIndex, setRailIndex] = useState<number | null>(null);
  const railRef = useRef<number | null>(null);
  const railUsedAt = useRef(0);
  const shareForRef = useRef<(seconds: number) => void>(() => {});
  const railGesture = usePanGesture({
    activateAfterLongPress: 250,
    runOnJS: true,
    onActivate: (event) => {
      haptics.action();
      railUsedAt.current = Date.now();
      const { absoluteX, absoluteY } = event;
      root.current?.measureInWindow((x, y) => setRail({ x: absoluteX - x, y: absoluteY - y }));
    },
    onUpdate: (event) => {
      const index = railStop(-event.translationY, RAIL_SECONDS.length);
      if (index === railRef.current) return;
      railRef.current = index;
      setRailIndex(index);
      if (index !== null) haptics.tick();
    },
    onDeactivate: (event) => {
      const index = railRef.current;
      if (index !== null && !event.canceled) {
        haptics.thud();
        shareForRef.current(RAIL_SECONDS[index]);
      }
    },
    onFinalize: () => {
      railUsedAt.current = Date.now();
      railRef.current = null;
      setRailIndex(null);
      setRail(null);
    },
  });
  // Planche 03 : appui long sur la carte de son dernier message, les réactions sortent en arc ; le
  // doigt glisse dessus sans se lever, lâcher sur une réaction l'envoie.
  const [arc, setArc] = useState<{ x: number; y: number } | null>(null);
  const [arcPick, setArcPick] = useState<number | null>(null);
  const arcRef = useRef<number | null>(null);
  const reactRef = useRef<(emoji: string) => void>(() => {});
  const arcGesture = usePanGesture({
    activateAfterLongPress: 300,
    runOnJS: true,
    onActivate: (event) => {
      haptics.action();
      const { absoluteX, absoluteY } = event;
      root.current?.measureInWindow((x, y) => setArc({ x: absoluteX - x, y: absoluteY - y }));
    },
    onUpdate: (event) => {
      const index = arcIndex(event.translationX, event.translationY, ARC_POINTS);
      if (index === arcRef.current) return;
      arcRef.current = index;
      setArcPick(index);
      if (index !== null) haptics.tick();
    },
    onDeactivate: (event) => {
      const index = arcRef.current;
      if (index !== null && !event.canceled) {
        haptics.thud();
        reactRef.current(ARC_EMOJIS[index]);
      }
    },
    onFinalize: () => {
      arcRef.current = null;
      setArcPick(null);
      setArc(null);
    },
  });
  // Juste après la roue, le doigt levé ne doit pas aussi ouvrir la liste.
  const openMoods = () => {
    if (Date.now() - wheelUsedAt.current > 400) setMoodOpen(true);
  };

  const header = (
    <View style={[styles.header, { paddingTop: top + 8 }]}>
      <StaticLily size={22} color={colors.text} />
      <Text style={styles.appName}>Nébula</Text>
    </View>
  );

  if (!partner || partner.pending) {
    return (
      <View style={styles.screen}>
        <PageBackdrop page="nous" />
        {header}
        <PairInvite pending={!!partner?.pending} request={getPendingRequests()[0] ?? null} onPair={onPair} onRequests={onRequests} />
      </View>
    );
  }

  const key = partner.publicKey;
  const profile = getContactProfile(key);
  const name = getDisplayName(key, partner.name);
  const online = chat.isContactOnline(key);
  const recording = chat.isRecordingVoice(key);
  const typing = chat.isTyping(key) || recording;
  const route = chat.getLink(key).route;
  const listening = isListeningNow(music.theirs, now);
  const last = getLastMessage(key);
  const unread = getUnreadCounts().get(key) ?? 0;
  const media = hiddenMedia.visible(getMediaMessages(key)).slice(0, MEDIA_COUNT);
  const openGallery = () => onMedia(partner);
  // Un appui sur une miniature ouvre CE média dans la visionneuse (un fichier ouvre la galerie).
  const openRecent = (message: Message, view: ViewRef | null) => {
    if (message.kind !== 'image' && message.kind !== 'video') {
      openGallery();
      return;
    }
    view?.measureInWindow(async (x, y, width, height) => {
      try {
        const loaded = await loadViewerMedia(message);
        setViewing({ message, rect: { x, y, width, height }, ...loaded });
      } catch (e) {
        log.warn('média récent', e);
        openGallery();
      }
    });
  };
  const status = recording ? t('chat.enregistreVocal') : typing ? t('nous.ecrit') : online ? (route === 'relay' ? t('nous.enLigneRelais') : t('nous.enLigneDirect')) : t('nous.horsLigne');
  const days = nextDate ? daysUntil(nextDate, now) : null;
  const away = distanceBetween(key, located, now);
  const cycleInfo = cycle.periods.length > 0 ? cycleSummary(cycle, now) : null;
  const cycleText = !cycleInfo
    ? null
    : cycleInfo.current
      ? t('cycle.carteJour', { n: cycleInfo.currentDay ?? 1 })
      : cycleInfo.late
        ? t('cycle.carteRetard')
        : cycleInfo.daysToNext === 0
          ? t('cycle.carteAujourdhui')
          : t('cycle.carteDans', { n: cycleInfo.daysToNext ?? 0 });
  // Nébula : les humeurs repartent de zéro chaque matin à 8 h (la question du matin les redemande).
  const reset = lastMoodReset(now);
  const theirMood = moods.theirs && moods.theirs.at >= reset ? moods.theirs : null;
  const myMood = moods.mine && moods.mine.at >= reset ? moods.mine : null;
  const pickMood = (mood: MoodId) => {
    haptics.success();
    chat.sendMood(key, mood);
  };
  pickMoodRef.current = pickMood;
  replyRef.current = () => onOpenChat(partner, true);
  const answerable = !!last && last.mine === 0 && last.kind !== 'system' && last.kind !== 'wallpaper';
  reactRef.current = (emoji) => {
    if (answerable && last && last.my_reaction !== emoji) chat.react(key, last.id, emoji);
  };
  shareForRef.current = (seconds) => onShareLocation(partner, seconds);
  const openLocation = () => {
    if (Date.now() - railUsedAt.current > 400) onShareLocation(partner);
  };

  // La photo de l'autre : sa fiche sort de la photo (planche « Profil qui sort de l'avatar »), avec les
  // mêmes actions que dans la conversation. « Tout le profil » ouvre la page Contact.
  const openPeek = () => {
    const settings = getConversationSettings(key);
    const muted = getMutedKinds(key).length;
    peekFrom(photoRef, {
      contactKey: key,
      name,
      subtitle: status,
      ephemeralValue: settings.ephemeral ? ephemeralLabel(settings.ephemeral, true) : t('menu.non'),
      notificationsValue: muted === 0 ? t('menu.toutes') : muted >= 5 ? t('menu.coupees') : t('menu.certaines'),
      onCall: () => chat.startCall(key, false),
      onMedia: () => onMedia(partner),
      onSearch: () => onSearch(partner),
      onEphemeral: () => onProfile(partner),
      onNotifications: () => onProfile(partner),
      onFullProfile: () => onProfile(partner),
    });
  };

  return (
    <View ref={root} collapsable={false} style={styles.screen}>
      <PageBackdrop page="nous" />
      <ScrollView ref={scrollRef} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[fixed.lilac]} progressBackgroundColor={fixed.cardSolid} />} scrollEnabled={!wheel && !rail && !arc} contentContainerStyle={{ paddingBottom: barSpace + 16 }} showsVerticalScrollIndicator={false}>
        {header}

        <Reanimated.View entering={enterUp(8, 260)} style={styles.who}>
          <Pressable ref={photoRef} onPress={openPeek} onLongPress={() => onProfile(partner)} accessibilityRole="button" accessibilityLabel={name}>
            <OnlineRing online={online} size={AVATAR} trace={arriving.current}>
              <View style={!online && styles.dim}>
                <Avatar uri={profile.photo_uri} size={AVATAR} />
              </View>
            </OnlineRing>
          </Pressable>
          <View style={styles.whoText}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <View style={styles.statusRow}>
              <Text style={[styles.status, { color: online || typing ? fixed.lilac : colors.textMuted }]}>{status}</Text>
              {/* Il écoute de la musique en ce moment : de petites barres qui bougent. */}
              {listening && <Equalizer size={12} />}
            </View>
          </View>
        </Reanimated.View>

        {/* Notifications coupées ou batterie « optimisée » : les messages arrivent en retard app fermée. */}
        <BackgroundCard />

        {/* Nébula : la conversation est une barre de message (son dernier message, l'heure, les nouveaux),
            avec un bouton rond qui ouvre la discussion : plus de carte « Conversation ». */}
        <Reanimated.View entering={enterUp(8, 260, 40)}>
          <Reanimated.View pointerEvents="none" style={[styles.cardReply, arrowStyle]}>
            <Reply size={20} color={fixed.lilac} strokeWidth={1.8} />
          </Reanimated.View>
          <GestureDetector gesture={arcGesture}>
          <View collapsable={false}>
          <GestureDetector gesture={cardGesture}>
          <Reanimated.View style={cardStyle}>
          <Pressable
            ref={cardRef}
            onPress={() => openFrom(cardRef.current, () => onOpenChat(partner))}
            onPressIn={() => {
              messagePress.onPressIn();
              cardLight.onPressIn();
            }}
            onPressOut={() => {
              messagePress.onPressOut();
              cardLight.onPressOut();
            }} onLongPress={HOLD_NOTHING} delayLongPress={300} accessibilityRole="button" accessibilityLabel={t('nous.conversation')} style={styles.message}>
            <Reanimated.View style={[styles.rowInner, messagePress.style]}>
            <View style={styles.flex}>
              <Text style={styles.messageText} numberOfLines={1}>
                {last ? describeMessage(last) : t('nous.premierMessage')}
              </Text>
              {last && (
                <Text style={styles.messageMeta} numberOfLines={1}>
                  {unread > 0 ? `${when(last.created_at, now)} · ${t('nous.nouveaux', { n: unread })}` : when(last.created_at, now)}
                </Text>
              )}
            </View>
            <View style={styles.messageButton}>
              <PressGlow light={cardLight} size={72} color={fixed.white} strength={0.6} centered={{ width: 48, height: 48 }} />
              <MessageCircle size={20} color={fixed.onGrainButton} strokeWidth={2} />
            </View>
            </Reanimated.View>
            <PressWake light={cardLight} radius={32} />
          </Pressable>
          </Reanimated.View>
          </GestureDetector>
          </View>
          </GestureDetector>
          {answerable && last && (
            <QuickReplies
              messageId={last.id}
              onText={(text) => chat.send(key, text)}
              onHeart={() => {
                if (last.my_reaction !== LIKE) chat.react(key, last.id, LIKE);
              }}
            />
          )}
        </Reanimated.View>

        {/* Quatre gestes, en ronds comme sur une fiche contact. */}
        <Reanimated.View entering={enterUp(8, 260, 80)} style={styles.actions}>
          <QuickAction
            label={t('nous.penseAToi')}
            badge={thoughts}
            onPress={() => onPense(partner)}
            hold={() => {
              chat.sendThought(key, true);
              haptics.success();
            }}
          >
            <StaticLily size={22} color={fixed.lilac} />
          </QuickAction>
          <QuickAction label={t('nous.appeler')} onPress={() => chat.startCall(key, false)} onLongPress={(ref) => callFrom(ref, () => chat.startCall(key, false), () => chat.startCall(key, true))}>
            <Phone size={22} color={fixed.lilac} strokeWidth={1.8} />
          </QuickAction>
          <GestureDetector gesture={railGesture}>
            <View collapsable={false} style={styles.flex}>
              <QuickAction label={t('nous.position')} onPress={openLocation}>
                <MapPin size={22} color={fixed.lilac} strokeWidth={1.8} />
              </QuickAction>
            </View>
          </GestureDetector>
          <QuickAction label={t('nous.photo')} onPress={() => onCamera(partner)}>
            <Camera size={22} color={fixed.lilac} strokeWidth={1.8} />
          </QuickAction>
        </Reanimated.View>

        {/* Aujourd'hui : une seule liste, des lignes de même forme (plus de petites cartes éparpillées). */}
        <View style={styles.mediaHead}>
          <Text style={styles.cap} accessibilityRole="header">
            {t('nous.aujourdhui')}
          </Text>
        </View>
        <Reanimated.View entering={enterUp(8, 260, 120)} style={styles.list}>
          <GestureDetector gesture={wheelGesture}>
            <View collapsable={false}>
              <TodayRow
                first
                label={t('humeur.titre')}
                detail={`${name} : ${theirMood ? t(`humeur.${theirMood.mood}`) : t('humeur.pasEncore')} · ${t('pense.toi')} : ${myMood ? t(`humeur.${myMood.mood}`) : t('humeur.choisir')}`}
                onPress={openMoods}
                icon={theirMood ? <MoodIcon mood={theirMood.mood} size={18} color={fixed.lilac} /> : <Plus size={18} color={fixed.lilac} strokeWidth={1.8} />}
              />
            </View>
          </GestureDetector>
          <TodayRow
            label={t('cycle.titre')}
            detail={cycleText ?? (cycleOwner(cycle, acceptedPairingFrom(key)) === 'me' ? t('cycle.carteSuivre') : t('cycle.carteAttente'))}
            value={cycleInfo?.current ? t('cycle.carteJourCourt', { n: cycleInfo.currentDay ?? 1 }) : undefined}
            onPress={onCycle}
            icon={<Droplet size={18} color={fixed.cycle.period} fill={cycleInfo?.current ? fixed.cycle.period : fixed.transparent} strokeWidth={1.8} />}
          />
          {away !== null && (
            <TodayRow
              label={t('distance.titre')}
              detail={t('distance.entreVous')}
              value={formatDistance(away, t('position.virgule'))}
              onPress={() => onMap(partner)}
              icon={<Navigation size={18} color={fixed.lilac} strokeWidth={1.8} />}
            />
          )}
          {spotifyAvailable() && <MusicRow name={name} onOpen={onMusic} />}
          <TodayRow
            label={t('nous.prochaineFois')}
            detail={nextDate ? new Intl.DateTimeFormat(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(nextDate) : t('nous.ajouterDate')}
            value={days !== null ? t('nous.jours', { n: days }) : undefined}
            onPress={onDates}
            icon={<CalendarGlyph color={fixed.lilac} size={18} />}
          />
        </Reanimated.View>

        {media.length > 0 && (
          <>
            <View style={styles.mediaHead}>
              <Text style={styles.cap}>{t('nous.mediasPartages')}</Text>
              <Pressable onPress={openGallery} hitSlop={10}>
                <Text style={styles.seeAll}>{t('nous.toutVoir')}</Text>
              </Pressable>
            </View>
            <View style={styles.media}>
              {media.map((message, index) => (
                <MediaTile key={message.id} message={message} index={index} blurred={blurRecent && viewing?.message.id !== message.id} onPress={(view) => openRecent(message, view)} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
      {/* Un média de la carte, ouvert seul ; en le fermant, on revient sur Nous. */}
      {viewing && <MediaViewer viewing={viewing} onClose={() => setViewing(null)} />}
      {arc && <ReactionArc x={arc.x} y={arc.y} emojis={ARC_EMOJIS} selected={arcPick} />}
      {rail && <PositionRail x={rail.x} y={rail.y} labels={RAIL_LABELS} selected={railIndex} />}
      {wheel && <MoodWheel x={wheel.x} y={wheel.y} hovered={hovered} />}
      {moodOpen && <MoodSheet current={myMood?.mood ?? null} onClose={() => setMoodOpen(false)} onPick={pickMood} />}
    </View>
  );
}

// La distance entre nous : sa dernière position en direct, et la mienne (celle que je lui partage en
// direct, sinon la dernière connue du téléphone). null si l'une des deux manque.
function distanceBetween(contact: string, located: boolean, now: number): number | null {
  let theirs: { latitude: number; longitude: number } | null = null;
  let mine: { latitude: number; longitude: number } | null = null;
  for (const message of getLocationMessages()) {
    if (message.contact !== contact) continue;
    const location = parseLocationText(message.text);
    if (!location || !isSharing(location, now)) continue;
    if (message.mine === 0 && !theirs) theirs = location;
    if (message.mine === 1 && !mine) mine = location;
  }
  if (!theirs) return null;
  if (!mine && located) {
    try {
      mine = lastKnownLocation();
    } catch (e) {
      log.warn('distance', e);
    }
  }
  return mine ? distanceKm(mine, theirs) : null;
}

// Choisir son humeur : une grille d'icônes au trait, l'autre la voit tout de suite.
function MoodSheet({ current, onClose, onPick }: { current: MoodId | null; onClose: () => void; onPick: (mood: MoodId) => void }) {
  const styles = useStyles();
  return (
    <Sheet title={t('humeur.question')} onClose={onClose}>
      {(close) => (
        // Nébula : l'horizon de la question du matin, derrière les humeurs.
        <View style={styles.moodGrid}>
          <LiquidFill look="horizon" />
          {MOODS.map((mood) => (
            <Pressable
              key={mood}
              onPress={() => close(() => onPick(mood))}
              accessibilityRole="radio"
              accessibilityState={{ checked: current === mood }}
              style={({ pressed }) => [styles.moodChoice, current === mood && styles.moodChoiceOn, pressed && styles.pressed]}
            >
              <MoodIcon mood={mood} size={24} color={fixed.white} />
              <Text style={styles.moodChoiceLabel}>{t(`humeur.${mood}`)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
}

// Un geste rapide : un rond sombre, son icône et son nom dessous ; un compteur éventuel en pastille.
// onLongPress : un menu sort du rond (Appeler : vocal ou vidéo). hold : un fin anneau lilas se remplit
// autour du rond pendant le maintien, puis l'action se fait (Pense à toi : une pensée forte).
function QuickAction({ label, badge, onPress, onLongPress, hold, children }: { label: string; badge?: number; onPress: () => void; onLongPress?: (ref: { current: ViewRef | null }) => void; hold?: () => void; children: ReactNode }) {
  const styles = useStyles();
  const press = usePressScale(0.9, 'souple');
  const self = useRef<ViewRef>(null);
  const circle = useRef<ViewRef>(null);
  const ring = useSharedValue(0);
  const ringIn = () => {
    if (hold) ring.set(withDelay(HOLD_START_MS, withTiming(1, { duration: QUICK_HOLD_MS - HOLD_START_MS, easing: Easing.linear })));
  };
  const ringOut = () => {
    cancelAnimation(ring);
    ring.set(withTiming(0, { duration: 150 }));
  };
  const follow = useFollow();
  return (
    <Pressable
      {...follow.handlers}
      ref={self}
      onPress={() => openFrom(self.current, onPress)}
      onLongPress={hold ? () => { ringOut(); hold(); } : onLongPress ? () => onLongPress(circle) : undefined}
      delayLongPress={hold ? QUICK_HOLD_MS : 380}
      onPressIn={() => {
        press.onPressIn();
        ringIn();
      }}
      onPressOut={() => {
        press.onPressOut();
        ringOut();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.action}
    >
      <Reanimated.View style={follow.style}>
      <Reanimated.View ref={circle} collapsable={false} style={[styles.actionCircle, press.style]}>
        {hold && <HoldRing size={56} progress={ring} />}
        {children}
        {!!badge && (
          <View style={styles.actionBadge}>
            <Text style={styles.actionBadgeText}>{badge}</Text>
          </View>
        )}
      </Reanimated.View>
      </Reanimated.View>
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

// Une ligne de la liste « Aujourd'hui » : icône, titre, détail, valeur et chevron.
function TodayRow({ label, detail, value, icon, first, onPress }: { label: string; detail: string; value?: string; icon: ReactNode; first?: boolean; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const press = usePressScale(0.97);
  const light = usePressLight();
  const self = useRef<ViewRef>(null);
  // Appuyée, son contenu rapetisse un peu et son fond s'éveille en lilas. La page qu'elle ouvre
  // naît d'elle (planche 02).
  return (
    <Pressable
      ref={self}
      onPress={() => openFrom(self.current, onPress)}
      onPressIn={() => {
        press.onPressIn();
        light.onPressIn();
      }}
      onPressOut={() => {
        press.onPressOut();
        light.onPressOut();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.row, !first && styles.rowBorder]}
    >
      <PressWake light={light} />
      <Reanimated.View style={[styles.rowInner, press.style]}>
      <View style={styles.rowIcon}>{icon}</View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle}>{label}</Text>
        <Text style={styles.rowDetail} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      {!!value && <RollingText text={value} style={styles.rowValue} />}
      <ChevronRight size={16} color={colors.textMuted} strokeWidth={2} />
      </Reanimated.View>
    </Pressable>
  );
}

// Nébula : ce que l'autre écoute sur Spotify, en ce moment ou en dernier. Un appui ouvre le morceau ;
// pas encore connecté ici, il propose de connecter son compte.
function MusicRow({ name, onOpen }: { name: string; onOpen: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { theirs } = useMusic();
  const connected = useSpotifyConnected();
  const [now, setNow] = useState(Date.now);
  const ref = useRef<ViewRef>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const live = isListeningNow(theirs, now);
  const musicPress = usePressScale(0.97);
  const musicLight = usePressLight();
  const detail = connected ? t('musique.rien', { nom: name }) : t('musique.connecter');
  // Un appui ouvre « Ce qu'elle écoute » (planche 11), depuis la ligne ; pas encore connecté : la connexion.
  const onPress = () => {
    if (!connected) connectSpotify().catch((e) => log.warn('spotify', e));
    else openFrom(ref.current, onOpen);
  };
  // La carte de lecture : grande pochette, titre en gras blanc, artiste dessous.
  if (theirs) {
    const label = `${live ? t('musique.ecoute', { nom: name }) : t('musique.aEcoute', { nom: name })} · ${live ? t('musique.maintenant') : relativeTime(theirs.at, now)}`;
    return (
      <Pressable ref={ref} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}, ${theirs.title}, ${theirs.artist}`} style={[styles.row, styles.rowBorder, styles.musicRow]}
        onPressIn={() => {
          musicPress.onPressIn();
          musicLight.onPressIn();
        }}
        onPressOut={() => {
          musicPress.onPressOut();
          musicLight.onPressOut();
        }}
      >
        <PressWake light={musicLight} />
        <Reanimated.View style={[styles.rowInner, musicPress.style]}>
          <VinylCover art={theirs.art} size={64} live={live} />
          <View style={styles.flex}>
            <Text style={styles.musicLabel} numberOfLines={1}>{label}</Text>
            <Text style={styles.musicTitle} numberOfLines={1}>{theirs.title}</Text>
            <Text style={styles.rowDetail} numberOfLines={1}>{theirs.artist}</Text>
          </View>
          {live && <Equalizer size={16} />}
          <ChevronRight size={16} color={colors.textMuted} strokeWidth={2} />
        </Reanimated.View>
      </Pressable>
    );
  }
  return (
    <TodayRow
      label={t('musique.titre')}
      detail={detail}
      onPress={connected ? onOpen : onPress}
      icon={<Music size={18} color={fixed.lilac} strokeWidth={1.8} />}
    />
  );
}

function CalendarGlyph({ color, size = 24 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
      <Path d="M16 2v4M8 2v4M3 10h18" />
    </Svg>
  );
}

const useStyles = createStyles((colors) => ({
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  musicRow: {
    paddingVertical: 12,
  },
  musicLabel: {
    fontSize: 12,
    color: fixed.mutedLight,
  },
  musicTitle: {
    marginTop: 2,
    fontSize: 16,
    fontWeight: '700',
    color: fixed.white,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  appName: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
    color: fixed.cardTextSoft,
  },
  message: {
    marginHorizontal: 12,
    minHeight: 64,
    paddingVertical: 8,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 32,
    backgroundColor: fixed.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  messageText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  messageMeta: {
    marginTop: 3,
    fontSize: 12,
    color: fixed.mutedLight,
  },
  cardReply: {
    position: 'absolute',
    left: 24,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  messageButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: fixed.grainButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingTop: 20,
  },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  actionCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: fixed.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: fixed.lilac,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: fixed.onGrainButton,
    fontVariant: ['tabular-nums'],
  },
  actionLabel: {
    fontSize: 12,
    color: fixed.cardTextSoft,
  },
  list: {
    marginHorizontal: 12,
    borderRadius: 22,
    backgroundColor: fixed.card,
    overflow: 'hidden',
  },
  rowInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: fixed.hairline,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  rowDetail: {
    marginTop: 2,
    fontSize: 12,
    color: fixed.mutedLight,
  },
  rowValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 18,
  },
  dim: {
    opacity: 0.55,
  },
  whoText: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: colors.text,
  },
  status: {
    marginTop: 4,
    fontSize: 13,
  },
  conversation: {
    marginHorizontal: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 4,
  },
  convTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  convTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  convWhen: {
    fontSize: 13,
    fontWeight: '600',
    color: fixed.lilac,
  },
  convBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  convPreview: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: fixed.cardText,
  },
  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: fixed.lilac,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.background,
  },
  duo: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    marginHorizontal: 12,
  },
  duoItem: {
    flex: 1,
  },
  small: {
    height: 92,
    paddingVertical: 14,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  penseTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  penseCount: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  smallLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  days: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    lineHeight: 28,
    color: colors.text,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
  mood: {
    marginTop: 8,
    marginHorizontal: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 10,
  },
  moodTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  moodRow: {
    flexDirection: 'row',
    gap: 12,
  },
  moodSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  moodTile: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodTileEmpty: {
    backgroundColor: fixed.transparent,
    borderWidth: 1,
    borderColor: fixed.smokeEdge,
  },
  moodWho: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  moodText: {
    fontSize: 13,
    color: fixed.cardTextSoft,
  },
  moodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    padding: 12,
    marginBottom: 8,
    borderRadius: 26,
    overflow: 'hidden',
  },
  moodChoice: {
    width: '31%',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: fixed.scrim,
  },
  moodChoiceOn: {
    borderWidth: 2,
    paddingVertical: 12,
    borderColor: fixed.white,
  },
  moodChoiceLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: fixed.white,
  },
  mediaHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  cap: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    letterSpacing: 0.72,
    textTransform: 'uppercase',
  },
  seeAll: {
    fontSize: 13,
    color: fixed.lilac,
  },
  media: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
  },
  tileWrap: {
    flex: 1,
  },
  tileVeil: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 7, 22, 0.25)',
  },
  tile: {
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: fixed.tile,
  },
  invite: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 12,
    paddingBottom: 120,
  },
  requestWrap: {
    alignSelf: 'stretch',
    marginBottom: 12,
  },
  request: {
    padding: 16,
    gap: 8,
  },
  requestTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  requestText: {
    fontSize: 13,
    lineHeight: 19,
    color: fixed.cardTextSoft,
    marginBottom: 4,
  },
  steps: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 8,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: fixed.card,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSignature,
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  inviteButtons: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 12,
  },
  inviteTitle: {
    marginTop: 12,
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: colors.text,
    textAlign: 'center',
  },
  inviteText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.onDarkMuted,
    textAlign: 'center',
  },
  inviteButton: {
    marginTop: 16,
    alignSelf: 'stretch',
  },
}));

