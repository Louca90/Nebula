import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, Text, View } from 'react-native';
import Reanimated, { SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { ArrowLeft, Download, Eye, EyeOff, X } from 'lucide-react-native';

import { getMediaMessages, Message } from '../chat/database';
import { setMediaHidden, useHiddenMedia } from '../chat/hiddenMedia';
import { chat } from '../chat/manager';
import { saveToGallery } from '../chat/media';
import { haptics } from '../haptics';
import { showDialog } from '../components/dialog';
import { IconButton, useInsets, useNavigationBarHeight } from '../components/ui';
import { t } from '../i18n';
import { EASE, enterUp, exitFade } from '../motion';
import { useBackInterceptor } from '../navigation/backInterceptors';
import { Contact } from '../storage';
import { createStyles, fixed, useColors } from '../theme';
import { ContactMedia, useMediaSelection } from './contact/ContactMedia';
import { Toast } from './chat/components/Toast';
import { getDisplayName } from '../chat/displayName';
import { PageBackdrop } from '../components/PageBackdrop';
import { GrainOverlay } from '../components/nebula';

// Planche « Elvira · Médias et visionneuse » : les photos, vidéos et fichiers échangés, sur fond noir, un
// sélecteur à trois onglets dont la pastille glisse, puis la grille. Une photo touchée s'agrandit depuis
// sa place dans la visionneuse. On passe d'un onglet à l'autre en glissant : les pages et la pastille
// suivent le doigt. Appui long : sélection (plusieurs à la fois), puis Enregistrer ou Masquer.
type Tab = 'photos' | 'videos' | 'files';
const TABS: Tab[] = ['photos', 'videos', 'files'];
const SLIDE_MS = 320;
// Au-delà d'un quart de page (ou d'un geste rapide), la page voisine prend la place.
const PAGE_COMMIT = 0.25;
const PAGE_FLING = 600;
const PAGE_TURN = { duration: SLIDE_MS, easing: EASE };

const ofTab = (tab: Tab) => (message: Message) => (tab === 'photos' ? message.kind === 'image' : tab === 'videos' ? message.kind === 'video' : message.kind === 'file');

function Tabs({ position, value, onChange }: { position: SharedValue<number>; value: Tab; onChange: (index: number) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const slot = (width - 6) / TABS.length;
  const pill = useAnimatedStyle(() => ({ width: slot, transform: [{ translateX: position.get() * slot }] }));
  return (
    <View style={styles.tabs} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} accessibilityRole="tablist">
      {width > 0 && <Reanimated.View style={[styles.pill, pill]} />}
      {TABS.map((tab, index) => (
        <Pressable
          key={tab}
          onPress={() => {
            if (tab === value) return;
            haptics.select();
            onChange(index);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === value }}
          style={styles.tab}
        >
          <Text style={[styles.tabLabel, { color: tab === value ? colors.text : colors.textMuted }]}>{t(`medias.${tab}`)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function MediaScreen({ contact, onBack }: { contact: Contact; onBack: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { top } = useInsets();
  const bottom = useNavigationBarHeight();
  const [messages] = useState(() => getMediaMessages(contact.publicKey));
  const hidden = useHiddenMedia();
  const [showHidden, setShowHidden] = useState(false);
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState(() => new Set([0]));
  const [width, setWidth] = useState(0);
  const pageWidth = useSharedValue(0);
  const position = useSharedValue(0);
  const start = useSharedValue(0);
  const selection = useMediaSelection();
  const [toast, setToast] = useState<{ text: string; token: number } | null>(null);
  const name = getDisplayName(contact.publicKey, contact.name);
  const hiddenCount = messages.filter(hidden.isHidden).length;
  const base = showHidden ? messages.filter(hidden.isHidden) : hidden.visible(messages);
  const tab = TABS[index];

  // Une page n'est dessinée qu'une fois visitée (ou voisine de la page affichée) : la galerie ne déchiffre
  // pas toutes les vidéos à l'ouverture.
  useEffect(() => {
    setVisited((current) => (current.has(index - 1) && current.has(index + 1) ? current : new Set([...current, index - 1, index, index + 1])));
  }, [index]);

  const settle = (next: number) => {
    setIndex(next);
  };
  const go = (next: number) => {
    position.set(withTiming(next, PAGE_TURN));
    setIndex(next);
  };

  const pan = usePanGesture({
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12],
    onBegin: () => {
      'worklet';
      start.set(Math.round(position.get()));
    },
    onUpdate: (event) => {
      'worklet';
      const page = pageWidth.get();
      if (page <= 0) return;
      let next = start.get() - event.translationX / page;
      // Au bout (photos à gauche, fichiers à droite), la page résiste : elle ne suit qu'un tiers du doigt.
      if (next < 0) next /= 3;
      if (next > TABS.length - 1) next = TABS.length - 1 + (next - (TABS.length - 1)) / 3;
      position.set(next);
    },
    onDeactivate: (event) => {
      'worklet';
      const page = pageWidth.get();
      const from = start.get();
      const step = event.translationX < -page * PAGE_COMMIT || event.velocityX < -PAGE_FLING ? 1 : event.translationX > page * PAGE_COMMIT || event.velocityX > PAGE_FLING ? -1 : 0;
      const target = Math.min(TABS.length - 1, Math.max(0, from + step));
      position.set(withTiming(target, PAGE_TURN));
      if (target !== from) scheduleOnRN(settle, target);
    },
  });
  const ribbon = useAnimatedStyle(() => ({ transform: [{ translateX: -position.get() * pageWidth.get() }] }));

  const selecting = selection.selected.size > 0;
  useBackInterceptor(selecting, selection.clear);
  const chosen = messages.filter((message) => selection.selected.has(message.id));
  const canSave = chosen.length > 0 && chosen.every((message) => message.kind === 'image' || message.kind === 'video');

  const save = async () => {
    try {
      for (const message of chosen) {
        await saveToGallery(message.file_uri ?? '', message.text);
        if (message.kind === 'image' || message.kind === 'video') chat.markSaved(contact.publicKey, message.id, message.kind);
      }
      haptics.success();
      setToast({ text: t('chat.enregistreTelephone'), token: Date.now() });
      selection.clear();
    } catch (e) {
      showDialog(t('commun.enregistrementImpossible'), String(e));
    }
  };
  const hide = () => {
    setMediaHidden(
      chosen.map(({ id }) => id),
      !showHidden,
    );
    haptics.success();
    const n = chosen.length;
    setToast({ text: showHidden ? t(n === 1 ? 'medias.reafficheUn' : 'medias.reaffiches', { n }) : t(n === 1 ? 'medias.masqueUn' : 'medias.masques', { n }), token: Date.now() });
    selection.clear();
  };
  const toggleHidden = () => {
    haptics.select();
    selection.clear();
    setShowHidden((current) => !current);
  };

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <PageBackdrop page="medias" />
      <View style={styles.header}>
        {selecting ? (
          <IconButton onPress={selection.clear} label={t('medias.annulerSelection')}>
            <X size={22} color={colors.text} strokeWidth={1.8} />
          </IconButton>
        ) : (
          <IconButton onPress={showHidden ? toggleHidden : onBack} label={t('commun.retour')}>
            <ArrowLeft size={22} color={colors.text} strokeWidth={1.8} />
          </IconButton>
        )}
        <View style={styles.headerText}>
          <Text style={styles.title}>
            {selecting
              ? t(selection.selected.size === 1 ? 'medias.selectionUn' : 'medias.selection', { n: selection.selected.size })
              : showHidden
                ? t('medias.masquesTitre')
                : t('nous.mediasPartages')}
          </Text>
          {!selecting && <Text style={styles.subtitle}>{t('medias.sousTitre', { nom: name, n: base.length })}</Text>}
        </View>
        {!selecting && (hiddenCount > 0 || showHidden) && (
          <IconButton onPress={toggleHidden} label={showHidden ? t('nous.mediasPartages') : t('medias.voirMasques', { n: hiddenCount })}>
            {showHidden ? <Eye size={20} color={colors.text} strokeWidth={1.8} /> : <EyeOff size={20} color={colors.textMuted} strokeWidth={1.8} />}
          </IconButton>
        )}
      </View>
      <Tabs position={position} value={tab} onChange={go} />
      <GestureDetector gesture={pan}>
        <View
          style={styles.pager}
          onLayout={(event) => {
            const measured = event.nativeEvent.layout.width;
            pageWidth.set(measured);
            setWidth(measured);
          }}
        >
          <Reanimated.View key={showHidden ? 'hidden' : 'shown'} entering={enterUp(10, 240)} style={[styles.ribbon, { width: width * TABS.length }, ribbon]}>
            {width > 0 &&
              TABS.map((page, pageIndex) => (
                <ScrollView key={page} style={{ width }} contentContainerStyle={[styles.content, { paddingBottom: 40 + (selecting ? 80 : 0) + bottom }]}>
                  {visited.has(pageIndex) && (
                    <ContactMedia messages={base.filter(ofTab(page))} fixedKind={page === 'files' ? 'files' : 'media'} selection={selection.props} />
                  )}
                </ScrollView>
              ))}
          </Reanimated.View>
        </View>
      </GestureDetector>
      {selecting && (
        <Reanimated.View entering={enterUp(16, 240)} exiting={exitFade()} style={[styles.actions, { bottom: bottom + 12 }]}>
          {canSave && (
            <Pressable onPress={save} accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <GrainOverlay opacity={0.25} />
              <Download size={20} color={fixed.white} strokeWidth={1.9} />
              <Text style={styles.actionLabel}>{t('medias.enregistrer')}</Text>
            </Pressable>
          )}
          <Pressable onPress={hide} accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <GrainOverlay opacity={0.25} />
            {showHidden ? <Eye size={20} color={fixed.white} strokeWidth={1.9} /> : <EyeOff size={20} color={fixed.white} strokeWidth={1.9} />}
            <Text style={styles.actionLabel}>{showHidden ? t('medias.afficher') : t('medias.masquer')}</Text>
          </Pressable>
        </Reanimated.View>
      )}
      {toast && (
        <View pointerEvents="none" style={[styles.toastPlace, { bottom: bottom + 12 }]}>
          <Toast text={toast.text} token={toast.token} />
        </View>
      )}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: fixed.black },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  headerText: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  subtitle: { fontSize: 12, color: fixed.lilac },
  tabs: { flexDirection: 'row', marginTop: 4, marginHorizontal: 12, marginBottom: 12, padding: 3, height: 38, borderRadius: 14, backgroundColor: colors.surface },
  pill: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: 11, backgroundColor: fixed.segment },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 13, fontWeight: '600' },
  pager: { flex: 1, overflow: 'hidden' },
  ribbon: { flex: 1, flexDirection: 'row' },
  content: { paddingHorizontal: 0 },
  actions: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 8,
    padding: 6,
    borderRadius: 26,
    backgroundColor: fixed.thumbFace,
    boxShadow: `0px 12px 30px ${colors.shadow}`,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 18, borderRadius: 22, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.08)' },
  actionLabel: { fontSize: 14, fontWeight: '600', color: fixed.white },
  pressed: { opacity: 0.6 },
  toastPlace: { position: 'absolute', left: 0, right: 0, height: 72 },
}));
