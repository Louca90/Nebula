import { ComponentRef, ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, PermissionsAndroid, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { EyeOff, Navigation } from 'lucide-react-native';

import { lastKnownLocation } from '../../modules/pear-native';
import { acceptedPairingFrom, describeMessage, getContactProfile, getConversationSettings, getLastMessage, getLocationMessages, getMediaMessages, getMutedKinds, getPendingRequests, getUnreadCounts, type Message, type PairingRequest } from '../chat/database';
import { getDisplayName } from '../chat/displayName';
import { useHiddenMedia } from '../chat/hiddenMedia';
import { distanceKm, formatDistance, isSharing, LOCATION_DURATIONS, parseLocationText } from '../chat/location';
import { chat } from '../chat/manager';
import { useMediaPreview } from '../chat/media';
import { useRecentBlur } from '../chat/recentBlur';
import { useBottomBarSpace } from '../components/BottomBar';
import { Equalizer } from '../components/Equalizer';
import { MoodWheel } from '../components/gestures/MoodWheel';
import { PositionRail } from '../components/gestures/PositionRail';
import { railStop } from '../components/gestures/rail';
import { ReactionArc } from '../components/gestures/ReactionArc';
import { RollingText } from '../components/gestures/RollingText';
import { VinylCover } from '../components/gestures/Vinyl';
import { Lily } from '../components/Lily';
import { MoodIcon } from '../components/MoodIcon';
import { PageBackdrop } from '../components/PageBackdrop';
import type { PairMode } from '../components/PairSheet';
import { callFrom, peekFrom } from '../components/popMenu';
import { Sheet } from '../components/Sheet';
import { useInsets } from '../components/ui';
import { cycleOwner, cycleSummary, useCycle } from '../couple/cycle';
import { daysUntil, useNextDate } from '../couple/dates';
import { type MoodId, MOODS, useMoods } from '../couple/mood';
import { lastMoodReset, moodSheetRequests, subscribeMoodSheet, takeMoodSheetRequest } from '../couple/moodAsk';
import { clampCenter, wheelIndex } from '../couple/moodWheel';
import { linkedSince } from '../couple/together';
import { useThoughtStats } from '../couple/thoughts';
import { haptics } from '../haptics';
import { dateLocale, t } from '../i18n';
import { Glyph, type GlyphName } from '../light/Glyph';
import { Glide, Rise, useInFront, useLightScroll, useUnits } from '../light/page';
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
import { Hero, heroLight, type HeroMode, heroModes } from './nous/Hero';
import { ARC_EMOJIS, LastMessage } from './nous/LastMessage';

// Onglet Nous : la planche « Une seule lumière ». En haut, sa photo et son état ; puis un seul grand signe posé
// dans la lumière (les jours avant de se revoir, les jours liés, les pensées, son humeur), son dernier message
// en vraie bulle, et quatre gestes. Plus bas, en faisant défiler : la journée et les médias partagés.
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
const AVATAR = 44;
const SIDE = 20;
// Les trois crans du rail Position : 15 min, 1 h, 8 h (les durées de la feuille de partage).
const RAIL_SECONDS = LOCATION_DURATIONS.slice(0, 3);
const RAIL_LABELS = [t('position.min15'), t('position.h1'), t('position.h8')];
const MEDIA_COUNT = 4;
// Maintien d'une action ronde : l'anneau attend un instant (simple appui) puis se remplit.
const HOLD_START_MS = 140;
const QUICK_HOLD_MS = 700;
// Le titre de la suite dépasse un peu au-dessus de la barre : on voit que la page continue.
const PEEK = 40;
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
  const onScroll = useLightScroll();
  const inFront = useInFront();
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
  // L'information montrée en grand : la prochaine date s'il y en a une, sinon les jours liés.
  const [chosen, setChosen] = useState<HeroMode | null>(null);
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
  const scrollRef = useRef<ComponentRef<typeof Reanimated.ScrollView>>(null);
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

  // Où finit le grand signe : la lumière se pose là.
  const start = Math.max(top + 10, 44);
  const horizonY = u(start + AVATAR + (14 + 176) * k);

  if (!partner || partner.pending) {
    return (
      <View style={styles.screen}>
        <PageBackdrop page="nous" light={heroLight('lies', horizonY, { next: null, since: now, mine: 0, theirs: 0, name: '', theirMood: null, myMood: null }, now)} />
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
  // Le grand signe et sa lumière.
  const modes = heroModes(nextDate);
  const mode = chosen && modes.includes(chosen) ? chosen : modes[0];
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
      <PageBackdrop page="nous" light={heroLight(mode, horizonY, info, now)} />
      <Reanimated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[fixed.lilac]} progressBackgroundColor={fixed.cardSolid} progressViewOffset={top} />}
        scrollEnabled={!wheel && !rail && !arc}
        contentContainerStyle={{ paddingBottom: barSpace + 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ minHeight: height - barSpace - PEEK, paddingTop: start }}>
          <Rise style={styles.header}>
            <Pressable ref={photoRef} onPress={() => onProfile(partner)} onLongPress={openPeek} accessibilityRole="button" accessibilityLabel={name} style={styles.who}>
              <Glide id="av">
                <Face uri={profile.photo_uri} name={name} size={AVATAR} />
              </Glide>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <View style={styles.statusRow}>
                  <SwapText text={status} style={styles.status} numberOfLines={1} />
                  {/* Il écoute de la musique en ce moment : de petites barres qui bougent. */}
                  {listening && <Equalizer size={12} />}
                </View>
              </View>
            </Pressable>
            {nextDate === null ? (
              <Round icon="calendar" size={44} label={t('lumiere.ajouterDate')} onPress={onDates} />
            ) : (
              <Round icon="bell" size={44} label={t('lumiere.demandes')} onPress={onRequests}>
                {getPendingRequests().length > 0 && <View style={styles.bellDot} />}
              </Round>
            )}
          </Rise>

          <Hero {...info} mode={mode} now={now} width={width} k={k} active={inFront} onNext={() => setChosen(modes[(modes.indexOf(mode) + 1) % modes.length])} onOpen={openMode} />

          <View style={styles.space} />
          {/* Notifications coupées ou batterie « optimisée » : les messages arrivent en retard app fermée. */}
          <BackgroundCard />

          <Rise i={4} style={styles.message}>
            <LastMessage
              last={last}
              time={last ? when(last.created_at, now) : ''}
              unread={unread}
              typing={typing}
              onOpen={() => onOpenChat(partner)}
              onReply={() => onOpenChat(partner, true)}
              onText={(text) => chat.send(key, text)}
              onHeart={() => react(LIKE)}
              onReact={react}
              onArc={showArc}
            />
          </Rise>

          <Rise i={5} style={styles.actions}>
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
            {spotifyAvailable() ? <QuickAction turn={3} icon="note" label={t('musique.titre')} onPress={onMusic} /> : <QuickAction turn={3} icon="camera" label={t('nous.photo')} onPress={() => onCamera(partner)} />}
            <QuickAction turn={4.5} icon="drop" label={t('cycle.titre')} onPress={onCycle} />
          </Rise>
        </View>

        {/* Aujourd'hui : une seule liste, des lignes de même forme. */}
        <Rise i={6} style={styles.below}>
          <Text style={styles.cap} accessibilityRole="header">
            {t('nous.aujourdhui')}
          </Text>
          <GestureDetector gesture={wheelGesture}>
            <View collapsable={false}>
              <TodayRow
                first
                label={t('humeur.titre')}
                detail={`${name} : ${theirMood ? t(`humeur.${theirMood.mood}`) : t('humeur.pasEncore')} · ${t('pense.toi')} : ${myMood ? t(`humeur.${myMood.mood}`) : t('humeur.choisir')}`}
                onPress={openMoods}
                icon={theirMood ? <MoodIcon mood={theirMood.mood} size={21} color={fixed.light.soft} /> : 'moon'}
              />
            </View>
          </GestureDetector>
          <GestureDetector gesture={railGesture}>
            <View collapsable={false}>
              <TodayRow label={t('nous.position')} detail={t('lumiere.partagerPosition')} onPress={openLocation} icon="pin" />
            </View>
          </GestureDetector>
          {away !== null && <TodayRow label={t('distance.titre')} detail={t('distance.entreVous')} value={formatDistance(away, t('position.virgule'))} onPress={() => onMap(partner)} icon={<Navigation size={20} color={fixed.light.soft} strokeWidth={1.7} />} />}
          <TodayRow
            label={t('cycle.titre')}
            detail={cycleText ?? (cycleOwner(cycle, acceptedPairingFrom(key)) === 'me' ? t('cycle.carteSuivre') : t('cycle.carteAttente'))}
            value={cycleInfo?.current ? t('cycle.carteJourCourt', { n: cycleInfo.currentDay ?? 1 }) : undefined}
            onPress={onCycle}
            icon="drop"
          />
          {spotifyAvailable() && <MusicRow name={name} onOpen={onMusic} />}
          <TodayRow
            label={t('nous.prochaineFois')}
            detail={nextDate ? new Intl.DateTimeFormat(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(nextDate) : t('nous.ajouterDate')}
            value={days !== null ? t('nous.jours', { n: days }) : undefined}
            onPress={onDates}
            icon="calendar"
          />

          {media.length > 0 && (
            <>
              <View style={styles.mediaHead}>
                <Text style={[styles.cap, styles.flex]}>{t('nous.mediasPartages')}</Text>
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
        </Rise>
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
      <Reanimated.View style={press.style}>
        <View ref={circle} collapsable={false} style={styles.actionCircle}>
          {hold && <HoldRing size={60} progress={ring} />}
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
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

// Une ligne de la liste « Aujourd'hui » : icône, titre, détail, valeur et chevron.
function TodayRow({ label, detail, value, icon, first, onPress }: { label: string; detail: string; value?: string; icon: GlyphName | ReactNode; first?: boolean; onPress: () => void }) {
  const styles = useStyles();
  const press = usePress();
  return (
    <Reanimated.View style={[!first && styles.rowBorder, press.style]}>
      <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${label}. ${detail}`} style={styles.row}>
        <View style={styles.rowIcon}>{typeof icon === 'string' ? <Glyph name={icon as GlyphName} color={fixed.light.soft} /> : icon}</View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>{label}</Text>
          <Text style={styles.rowDetail} numberOfLines={1}>
            {detail}
          </Text>
        </View>
        {!!value && <RollingText text={value} style={styles.rowValue} />}
        <Glyph name="go" size={17} stroke={2} color={fixed.light.idle} />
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
      <Reanimated.View style={[styles.rowBorder, press.style]}>
        <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${label}, ${theirs.title}, ${theirs.artist}`} style={styles.row}>
          <VinylCover art={theirs.art} size={56} live={live} />
          <View style={styles.flex}>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {label}
            </Text>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {theirs.title}
            </Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {theirs.artist}
            </Text>
          </View>
          {live && <Equalizer size={16} />}
          <Glyph name="go" size={17} stroke={2} color={fixed.light.idle} />
        </Pressable>
      </Reanimated.View>
    );
  }
  return <TodayRow label={t('musique.titre')} detail={detail} onPress={onPress} icon="note" />;
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: SIDE },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 20, fontWeight: '600', letterSpacing: -0.4, color: fixed.light.ink },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { fontSize: 14, color: fixed.light.soft },
  bellDot: { position: 'absolute', top: 10, right: 11, width: 9, height: 9, borderRadius: 5, backgroundColor: fixed.light.lilac },
  space: { flex: 1, minHeight: 14 },
  message: { paddingHorizontal: SIDE },
  actions: { flexDirection: 'row', paddingHorizontal: 12, marginTop: 18 },
  action: { flex: 1, alignItems: 'center', gap: 8 },
  actionCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: fixed.light.raised, alignItems: 'center', justifyContent: 'center' },
  actionBadge: { position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: fixed.light.pale, alignItems: 'center', justifyContent: 'center' },
  actionBadgeText: { fontSize: 11, fontWeight: '700', color: fixed.light.onPale, fontVariant: ['tabular-nums'] },
  actionLabel: { fontSize: 13, fontWeight: '500', color: fixed.light.label },
  below: { paddingHorizontal: SIDE, paddingTop: 22 },
  cap: { fontSize: 15, fontWeight: '600', color: fixed.light.soft },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: fixed.light.line },
  rowIcon: { width: 24, alignItems: 'center' },
  rowTitle: { fontSize: 16, fontWeight: '500', color: fixed.light.ink },
  rowDetail: { marginTop: 1, fontSize: 14, color: fixed.light.soft },
  rowValue: { fontSize: 15, fontWeight: '600', color: fixed.light.ink, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },
  moodGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, paddingVertical: 12, marginBottom: 8 },
  moodChoice: { width: '31%', alignItems: 'center', gap: 6, paddingVertical: 16, borderRadius: 26, backgroundColor: fixed.light.raised },
  moodChoiceOn: { backgroundColor: fixed.light.ink },
  moodChoiceLabel: { fontSize: 13, fontWeight: '600', color: fixed.light.ink },
  moodChoiceLabelOn: { color: fixed.light.onInk },
  mediaHead: { flexDirection: 'row', alignItems: 'center', paddingTop: 24, paddingBottom: 12 },
  seeAll: { fontSize: 14, fontWeight: '500', color: fixed.light.lilac },
  media: { flexDirection: 'row', gap: 6 },
  tileWrap: { flex: 1 },
  tileVeil: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.scrim },
  tile: { aspectRatio: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: fixed.tile },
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
