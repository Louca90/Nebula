import { ComponentRef, ReactElement, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { EyeOff } from 'lucide-react-native';

import { acceptedPairingFrom, describeMessage, getContactProfile, getConversationSettings, getLastMessage, getMediaMessages, getMutedKinds, getPendingRequests, getUnreadCounts, type Message, type PairingRequest } from '../chat/database';
import { getDisplayName } from '../chat/displayName';
import { useHiddenMedia } from '../chat/hiddenMedia';
import { formatDistance, LOCATION_DURATIONS } from '../chat/location';
import { chat } from '../chat/manager';
import { useMediaPreview } from '../chat/media';
import { useRecentBlur } from '../chat/recentBlur';
import { useBottomBarSpace } from '../components/BottomBar';
import { Equalizer } from '../components/Equalizer';
import { MoodWheel } from '../components/gestures/MoodWheel';
import { PositionRail } from '../components/gestures/PositionRail';
import { railStop } from '../components/gestures/rail';
import { ReactionArc } from '../components/gestures/ReactionArc';
import { VinylCover } from '../components/gestures/Vinyl';
import { Lily } from '../components/Lily';
import { MoodIcon } from '../components/MoodIcon';
import { OnlineRing, useRingArrival } from '../components/OnlineRing';
import type { PairMode } from '../components/PairSheet';
import { useFollow } from '../components/follow';
import { callFrom, peekFrom } from '../components/popMenu';
import { Sheet } from '../components/Sheet';
import { useInsets } from '../components/ui';
import { cycleOwner, cycleSummary, useCycle } from '../couple/cycle';
import { daysUntil, useNextDate } from '../couple/dates';
import { distanceBetween, useLocated } from '../couple/distance';
import { type MoodId, MOODS, useMoods } from '../couple/mood';
import { lastMoodReset, moodSheetRequests, subscribeMoodSheet, takeMoodSheetRequest } from '../couple/moodAsk';
import { clampCenter, wheelIndex } from '../couple/moodWheel';
import { linkedSince } from '../couple/together';
import { useThoughtStats } from '../couple/thoughts';
import { haptics } from '../haptics';
import { dateLocale, t } from '../i18n';
import { Glyph, type GlyphName } from '../light/Glyph';
import { Glide, PageLight, Rise, useInFront, useLightScroll, useUnits } from '../light/page';
import { Face, Idle, LightButton, Round, SwapText, usePress } from '../light/parts';
import { log } from '../log';
import { enterUp } from '../motion';
import { connectSpotify, isListeningNow, spotifyAvailable, useMusic, useSpotifyConnected } from '../music/spotify';
import { useScrollTopOnReselect } from '../navigation/tabReselect';
import type { Contact } from '../storage';
import { createStyles, fixed, useColors } from '../theme';
import { HoldRing } from './chat/components/HoldRing';
import { loadViewerMedia, MediaViewer, type Viewing } from './chat/components/MediaViewer';
import { LIKE } from './chat/constants';
import { ephemeralLabel } from './chat/format';
import { relativeTime } from './home/listFormat';
import { BackgroundCard } from './nous/BackgroundCard';
import { Hero, heroLight, type HeroMode, heroModes, LINE, SIGN } from './nous/Hero';
import { ARC_EMOJIS, LastMessage } from './nous/LastMessage';

// Onglet Nous : sa photo et son état, la conversation, quatre gestes, la journée et les médias partagés. Tout
// tient sur un écran. La lumière est posée au ras de la barre du bas, d'un bord à l'autre, et ne défile pas.
type Props = {
  contacts: Contact[];
  // reply : la carte du dernier message a été glissée vers la droite (répondre à son dernier message).
  // write : prête à écrire ; reply : prête à répondre au dernier message.
  onOpenChat: (contact: Contact, intent?: 'write' | 'reply') => void;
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
const AVATAR = 60;
const ACTION = 58;
const SIDE = 20;
// Les trois crans du rail Position : 15 min, 1 h, 8 h (les durées de la feuille de partage).
const RAIL_SECONDS = LOCATION_DURATIONS.slice(0, 3);
const RAIL_LABELS = [t('position.min15'), t('position.h1'), t('position.h8')];
const MEDIA_COUNT = 4;
// Maintien d'une action ronde : l'anneau attend un instant (simple appui) puis se remplit.
const HOLD_START_MS = 140;
const QUICK_HOLD_MS = 700;

// Tout tient dans un écran, sauf les médias qui dépassent dessous : le grand signe prend la place que laissent
// l'en-tête, la bulle, les gestes, les tuiles et la musique.
const HEADER = 76;
const MESSAGE = 142;
const ACTIONS = 110;
const TILES = 76;
const MUSIC = 70;
const SIGN_MIN = 112;
let kept: HeroMode | null = null;
// Pas encore liés : rien à montrer, seulement la lumière.
const NOBODY = { next: null, since: 0, mine: 0, theirs: 0, name: '', theirMood: null, myMood: null };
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
        <Reanimated.View entering={enterUp(10, 300)} style={[styles.requestWrap, styles.request]}>
          <Text style={styles.requestTitle}>{t('nous.demandeRecue', { nom: request.name || t('app.contact') })}</Text>
          <Text style={styles.requestText}>{t('nous.demandeAide')}</Text>
          <LightButton color="violet" label={t('nous.voirDemande')} onPress={onRequests} />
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
            <LightButton color="violet" icon="camera" label={t('nous.scanner')} onPress={() => onPair('scan')} />
            <LightButton label={t('nous.montrer')} onPress={() => onPair('code')} />
          </View>
        </>
      )}
    </View>
  );
}

export function NousScreen({ contacts, onOpenChat, onProfile, onSearch, onMedia, onPense, onDates, onCycle, onMusic, onMap, onShareLocation, onCamera, onPair, onRequests }: Props) {
  const styles = useStyles();
  const { top } = useInsets();
  const barSpace = useBottomBarSpace();
  const { width, height, k, u } = useUnits();
  const arriving = useRingArrival();
  useSyncExternalStore(chat.subscribe, chat.getVersion);
  // Rien que vous deux : la première personne liée (une demande en attente sinon).
  const partner = contacts.find((contact) => !contact.pending) ?? contacts[0] ?? null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const nextDate = useNextDate();
  const thoughts = useThoughtStats();
  const inFront = useInFront();
  // L'information montrée en grand, gardée en changeant d'onglet.
  const [chosen, setChosen] = useState<HeroMode | null>(kept);
  const choose = (mode: HeroMode) => {
    kept = mode;
    setChosen(mode);
  };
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
  const located = useLocated(now);

  // Planche 08 : appui long sur la ligne Humeur, la roue sort autour du doigt ; glisser choisit, lâcher
  // envoie, lâcher au centre annule. L'appui simple ouvre toujours la liste des humeurs.
  const root = useRef<ViewRef>(null);
  const scrollRef = useRef<ComponentRef<typeof Reanimated.ScrollView>>(null);
  useScrollTopOnReselect('home', scrollRef);
  // Le grand signe est posé dans la lumière : elle monte avec lui.
  const onScroll = useLightScroll();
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
  const photoRef = useRef<ViewRef>(null);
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
  // Maintenir son dernier message : les réactions sortent en arc, par-dessus la page (voir LastMessage).
  const [arc, setArc] = useState<{ x: number; y: number; picked: number | null } | null>(null);
  const showArc = (at: { x: number; y: number } | null, picked: number | null) => {
    if (!at) setArc(null);
    else root.current?.measureInWindow((x, y) => setArc({ x: at.x - x, y: at.y - y, picked }));
  };
  // Juste après la roue, le doigt levé ne doit pas aussi ouvrir la liste.
  const openMoods = () => {
    if (Date.now() - wheelUsedAt.current > 400) setMoodOpen(true);
  };

  const start = Math.max(top + 8, 40);
  const withMusic = spotifyAvailable();
  const rest = height - barSpace - start - HEADER - LINE - MESSAGE - ACTIONS - TILES - (withMusic ? MUSIC : 0);
  const sign = Math.min(SIGN * k, Math.max(SIGN_MIN, rest));
  // Où finit le grand signe : la lumière se pose là.
  const horizonY = u(start + HEADER + sign + 3);

  if (!partner || partner.pending) {
    return (
      <View style={styles.screen}>
        <PageLight light={heroLight('lies', u(height - barSpace), NOBODY)} />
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
  const status = recording ? t('chat.enregistreVocal') : typing ? t('lumiere.ecritMessage') : online ? (route === 'relay' ? t('nous.enLigneRelais') : t('lumiere.enLigne')) : t('nous.horsLigne');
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
  const react = (emoji: string) => {
    if (last && last.my_reaction !== emoji) chat.react(key, last.id, emoji);
  };
  // Le grand signe et sa lumière : la prochaine date, sinon son humeur, sinon les jours liés.
  const modes = heroModes(nextDate);
  const mode = chosen && modes.includes(chosen) ? chosen : nextDate !== null ? 'date' : theirMood ? 'humeur' : 'lies';
  const info = { next: nextDate, since: linkedSince(key), mine: thoughts.mineToday, theirs: thoughts.theirsToday, name, theirMood: theirMood?.mood ?? null, myMood: myMood?.mood ?? null };
  const openMode = () => {
    if (mode === 'pensees') onPense(partner);
    else if (mode === 'humeur') setMoodOpen(true);
    else onDates();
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
      <PageLight light={heroLight(mode, horizonY, info)} />
      <Reanimated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        overScrollMode="never"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[fixed.lilac]} progressBackgroundColor={fixed.cardSolid} progressViewOffset={top} />}
        scrollEnabled={!wheel && !rail && !arc}
        contentContainerStyle={{ paddingTop: start, paddingBottom: barSpace + 8 }}
        showsVerticalScrollIndicator={false}
      >
        <Rise style={styles.header}>
          <Pressable ref={photoRef} onPress={() => onProfile(partner)} onLongPress={openPeek} accessibilityRole="button" accessibilityLabel={name} style={styles.who}>
            <OnlineRing online={online} size={AVATAR} trace={arriving.current}>
              <Glide id="av">
                <Face uri={profile.photo_uri} name={name} size={AVATAR} />
              </Glide>
            </OnlineRing>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <View style={styles.statusRow}>
                <SwapText text={status} style={[styles.status, (online || typing) && styles.statusOn]} numberOfLines={1} />
                {/* Il écoute de la musique en ce moment : de petites barres qui bougent. */}
                {listening && <Equalizer size={12} />}
              </View>
            </View>
          </Pressable>
          {/* Ton humeur : un appui ouvre la liste, un appui long sort la roue autour du doigt. */}
          <GestureDetector gesture={wheelGesture}>
            <View collapsable={false}>
              <Round icon={<MoodIcon mood={myMood?.mood ?? 'bien'} size={21} color={myMood ? fixed.light.lilac : fixed.light.ink} />} size={48} label={t('lumiere.tonHumeur')} onPress={openMoods} />
            </View>
          </GestureDetector>
        </Rise>

        <Hero {...info} mode={mode} now={now} width={width} height={sign} active={inFront} onNext={() => choose(modes[(modes.indexOf(mode) + 1) % modes.length])} onOpen={openMode} />

        {/* Notifications coupées ou batterie « optimisée » : les messages arrivent en retard app fermée. */}
        <BackgroundCard />

        <Rise i={3} style={styles.message}>
          <LastMessage
            name={name}
            last={last}
            time={last ? when(last.created_at, now) : ''}
            unread={unread}
            typing={typing}
            onOpen={() => onOpenChat(partner)}
            onWrite={() => onOpenChat(partner, 'write')}
            onReply={() => onOpenChat(partner, 'reply')}
            onText={(text) => chat.send(key, text)}
            onHeart={() => react(LIKE)}
            onReact={react}
            onArc={showArc}
          />
        </Rise>

        {/* Quatre gestes, en ronds. */}
        <Rise i={4} style={styles.actions}>
          <QuickAction
            turn={0}
            icon="heart"
            label={t('nous.penseAToi')}
            badge={thoughts.theirsToday}
            onPress={() => onPense(partner)}
            hold={() => {
              chat.sendThought(key, true);
              haptics.success();
            }}
          />
          <QuickAction turn={1.5} icon="phone" label={t('nous.appeler')} onPress={() => chat.startCall(key, false)} onLongPress={(ref) => callFrom(ref, () => chat.startCall(key, false), () => chat.startCall(key, true))} />
          <GestureDetector gesture={railGesture}>
            <View collapsable={false} style={styles.flex}>
              <QuickAction turn={3} icon="pin" label={t('nous.position')} onPress={openLocation} />
            </View>
          </GestureDetector>
          <QuickAction turn={4.5} icon="camera" label={t('nous.photo')} onPress={() => onCamera(partner)} />
        </Rise>

        {/* La journée, en grands chiffres. */}
        <Rise i={5} style={styles.tiles}>
          <Tile
            icon="drop"
            label={t('cycle.titre')}
            value={!cycleInfo ? t(cycleOwner(cycle, acceptedPairingFrom(key)) === 'me' ? 'lumiere.suivre' : 'lumiere.voir') : cycleInfo.current ? t('cycle.carteJourCourt', { n: cycleInfo.currentDay ?? 1 }) : cycleInfo.late ? t('cycle.carteRetard') : cycleInfo.daysToNext === 0 ? t('cycle.carteAujourdhui') : t('cycle.carteDans', { n: cycleInfo.daysToNext ?? 0 })}
            onPress={onCycle}
          />
          {away !== null && <Tile icon="pin" label={t('lumiere.distance')} value={formatDistance(away, t('position.virgule'))} onPress={() => onMap(partner)} />}
          <Tile icon="calendar" label={t('lumiere.revoir')} value={days !== null ? t('nous.jours', { n: days }) : t('lumiere.ajouterCourt')} onPress={onDates} />
        </Rise>
        {withMusic && (
          <Rise i={6}>
            <MusicRow name={name} onOpen={onMusic} />
          </Rise>
        )}

        {media.length > 0 && (
          <Rise i={7}>
            <View style={styles.mediaHead}>
              <Text style={styles.cap} accessibilityRole="header">
                {t('nous.mediasPartages')}
              </Text>
              <Pressable onPress={openGallery} hitSlop={12} accessibilityRole="button">
                <Text style={styles.seeAll}>{t('nous.toutVoir')}</Text>
              </Pressable>
            </View>
            <View style={styles.media}>
              {media.map((message, index) => (
                <MediaTile key={message.id} message={message} index={index} blurred={blurRecent && viewing?.message.id !== message.id} onPress={(view) => openRecent(message, view)} />
              ))}
            </View>
          </Rise>
        )}
      </Reanimated.ScrollView>
      {/* Un média de la carte, ouvert seul ; en le fermant, on revient sur Nous. */}
      {viewing && <MediaViewer viewing={viewing} onClose={() => setViewing(null)} />}
      {arc && <ReactionArc x={arc.x} y={arc.y} emojis={ARC_EMOJIS} selected={arc.picked} />}
      {rail && <PositionRail x={rail.x} y={rail.y} labels={RAIL_LABELS} selected={railIndex} />}
      {wheel && <MoodWheel x={wheel.x} y={wheel.y} hovered={hovered} />}
      {moodOpen && <MoodSheet current={myMood?.mood ?? null} onClose={() => setMoodOpen(false)} onPick={pickMood} />}
    </View>
  );
}

// Choisir son humeur : une grille d'icônes au trait, l'autre la voit tout de suite.
function MoodSheet({ current, onClose, onPick }: { current: MoodId | null; onClose: () => void; onPick: (mood: MoodId) => void }) {
  const styles = useStyles();
  return (
    <Sheet title={t('humeur.question')} onClose={onClose}>
      {(close) => (
        <View style={styles.moodGrid}>
          {MOODS.map((mood) => (
            <Pressable
              key={mood}
              onPress={() => close(() => onPick(mood))}
              accessibilityRole="radio"
              accessibilityState={{ checked: current === mood }}
              style={({ pressed }) => [styles.moodChoice, current === mood && styles.moodChoiceOn, pressed && styles.pressed]}
            >
              <MoodIcon mood={mood} size={24} color={current === mood ? fixed.light.onInk : fixed.light.ink} />
              <Text style={[styles.moodChoiceLabel, current === mood && styles.moodChoiceLabelOn]}>{t(`humeur.${mood}`)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
}

// Un geste rapide : un rond, son nom dessous ; un compteur éventuel en pastille.
// onLongPress : un menu sort du rond (Appeler : vocal ou vidéo). hold : un fin anneau lilas se remplit
// autour du rond pendant le maintien, puis l'action se fait (Pense à toi : une pensée forte).
function QuickAction({ icon, label, badge, turn, onPress, onLongPress, hold }: { icon: GlyphName; label: string; badge?: number; turn: number; onPress: () => void; onLongPress?: (ref: { current: ViewRef | null }) => void; hold?: () => void }) {
  const styles = useStyles();
  const press = usePress(0.94);
  const follow = useFollow();
  const circle = useRef<ViewRef>(null);
  const ring = useSharedValue(0);
  const ringIn = () => {
    if (hold) ring.set(withDelay(HOLD_START_MS, withTiming(1, { duration: QUICK_HOLD_MS - HOLD_START_MS, easing: Easing.linear })));
  };
  const ringOut = () => {
    cancelAnimation(ring);
    ring.set(withTiming(0, { duration: 150 }));
  };
  return (
    <Pressable
      {...follow.handlers}
      onPress={onPress}
      onLongPress={
        hold
          ? () => {
              ringOut();
              hold();
            }
          : onLongPress
            ? () => onLongPress(circle)
            : undefined
      }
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
      <Reanimated.View style={press.style}>
        <View ref={circle} collapsable={false} style={styles.actionCircle}>
          {hold && <HoldRing size={ACTION} progress={ring} />}
          <Idle kind="wiggle" delay={1 + turn * 1.6}>
            <Glyph name={icon} color={fixed.light.ink} />
          </Idle>
          {!!badge && (
            <View style={styles.actionBadge}>
              <Text style={styles.actionBadgeText}>{badge}</Text>
            </View>
          )}
        </View>
      </Reanimated.View>
      </Reanimated.View>
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

// Une tuile : ce que c'est, et sa valeur en grand.
function Tile({ label, value, icon, onPress }: { label: string; value: string; icon: GlyphName | ReactElement; onPress: () => void }) {
  const styles = useStyles();
  const press = usePress();
  return (
    <Reanimated.View style={[styles.flex, press.style]}>
      <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} style={styles.tileCard}>
        <View style={styles.tileHead}>
          {typeof icon === 'string' ? <Glyph name={icon} size={15} stroke={2} color={fixed.light.lilac} /> : icon}
          <Text style={styles.tileLabel} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {value}
        </Text>
      </Pressable>
    </Reanimated.View>
  );
}

// Nébula : ce que l'autre écoute sur Spotify, en ce moment ou en dernier. Un appui ouvre le morceau ;
// pas encore connecté ici, il propose de connecter son compte.
function MusicRow({ name, onOpen }: { name: string; onOpen: () => void }) {
  const styles = useStyles();
  const { theirs } = useMusic();
  const connected = useSpotifyConnected();
  const [now, setNow] = useState(Date.now);
  const press = usePress();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const live = isListeningNow(theirs, now);
  const detail = connected ? t('musique.rien', { nom: name }) : t('musique.connecter');
  // Un appui ouvre « Ce qu'elle écoute » (planche 11) ; pas encore connecté : la connexion.
  const onPress = () => {
    if (!connected) connectSpotify().catch((e) => log.warn('spotify', e));
    else onOpen();
  };
  if (theirs) {
    const label = `${live ? t('musique.ecoute', { nom: name }) : t('musique.aEcoute', { nom: name })} · ${live ? t('musique.maintenant') : relativeTime(theirs.at, now)}`;
    return (
      <Reanimated.View style={press.style}>
        <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${label}, ${theirs.title}, ${theirs.artist}`} style={styles.music}>
          <VinylCover art={theirs.art} size={44} live={live} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {theirs.title}
            </Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {label}
            </Text>
          </View>
          {live && <Equalizer size={16} />}
          <Glyph name="go" size={17} stroke={2} color={fixed.light.idle} />
        </Pressable>
      </Reanimated.View>
    );
  }
  return (
    <Reanimated.View style={press.style}>
      <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${t('musique.titre')}. ${detail}`} style={styles.music}>
        <View style={styles.musicIcon}>
          <Glyph name="note" color={fixed.light.lilac} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>{t('musique.titre')}</Text>
          <Text style={styles.rowDetail} numberOfLines={1}>
            {detail}
          </Text>
        </View>
        <Glyph name="go" size={17} stroke={2} color={fixed.light.idle} />
      </Pressable>
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: SIDE, height: HEADER, paddingBottom: 12 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.6, color: fixed.light.ink },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 },
  status: { fontSize: 14, color: fixed.light.soft },
  statusOn: { color: fixed.light.lilac },
  message: { minHeight: 142, justifyContent: 'flex-end', paddingHorizontal: SIDE },
  actions: { flexDirection: 'row', paddingHorizontal: 8, marginTop: 14, marginBottom: 12 },
  action: { flex: 1, alignItems: 'center', gap: 7 },
  actionCircle: { width: ACTION, height: ACTION, borderRadius: ACTION / 2, backgroundColor: fixed.light.raised, alignItems: 'center', justifyContent: 'center' },
  actionBadge: { position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: fixed.light.pale, alignItems: 'center', justifyContent: 'center' },
  actionBadgeText: { fontSize: 11, fontWeight: '700', color: fixed.light.onPale, fontVariant: ['tabular-nums'] },
  actionLabel: { fontSize: 13, fontWeight: '500', color: fixed.light.label },
  // La lumière se voit un peu à travers les tuiles.
  tiles: { flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  tileCard: { height: TILES - 8, justifyContent: 'center', gap: 2, paddingHorizontal: 14, borderRadius: 24, backgroundColor: fixed.light.veil },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileLabel: { flexShrink: 1, fontSize: 13, lineHeight: 18, color: fixed.light.soft },
  tileValue: { fontSize: 21, lineHeight: 27, fontWeight: '700', letterSpacing: -0.4, color: fixed.light.ink, fontVariant: ['tabular-nums'] },
  music: { height: MUSIC - 8, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, marginHorizontal: 12, paddingLeft: 9, paddingRight: 14, borderRadius: 24, backgroundColor: fixed.light.veil },
  musicIcon: { width: 44, alignItems: 'center' },
  cap: { flex: 1, fontSize: 14, fontWeight: '600', color: fixed.light.label },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: fixed.light.ink },
  rowDetail: { fontSize: 13, lineHeight: 17, color: fixed.light.soft },
  pressed: { opacity: 0.8 },
  moodGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, paddingVertical: 12, marginBottom: 8 },
  moodChoice: { width: '31%', alignItems: 'center', gap: 6, paddingVertical: 16, borderRadius: 26, backgroundColor: fixed.light.raised },
  moodChoiceOn: { backgroundColor: fixed.light.ink },
  moodChoiceLabel: { fontSize: 13, fontWeight: '600', color: fixed.light.ink },
  moodChoiceLabelOn: { color: fixed.light.onInk },
  mediaHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SIDE, paddingTop: 14, paddingBottom: 8 },
  seeAll: { fontSize: 14, fontWeight: '600', color: fixed.light.lilac },
  media: { flexDirection: 'row', gap: 6, paddingHorizontal: 12 },
  tileWrap: { flex: 1 },
  tileVeil: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.scrim },
  tile: { height: 76, borderRadius: 18, overflow: 'hidden', backgroundColor: fixed.tile },
  invite: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 12, paddingBottom: 120 },
  requestWrap: { alignSelf: 'stretch', marginBottom: 12 },
  request: { padding: 18, gap: 8, borderRadius: 26, backgroundColor: fixed.light.surface },
  requestTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  requestText: { fontSize: 14, lineHeight: 20, color: fixed.light.soft, marginBottom: 6 },
  steps: { alignSelf: 'stretch', marginTop: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: fixed.light.line },
  stepNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: fixed.light.raised, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { fontSize: 13, fontWeight: '700', color: fixed.light.pale },
  stepText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
  inviteButtons: { alignSelf: 'stretch', gap: 10, marginTop: 12 },
  inviteTitle: { marginTop: 12, fontSize: 30, fontWeight: '600', letterSpacing: -0.75, color: colors.text, textAlign: 'center' },
  inviteText: { fontSize: 15, lineHeight: 21, color: fixed.light.soft, textAlign: 'center' },
}));
