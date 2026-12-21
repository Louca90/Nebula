import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { interpolateColor, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';
import { File as FsFile } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Check } from 'lucide-react-native';

import { Message } from '../../chat/database';
import { formatSize } from '../../chat/files';
import { exportCopy, retainOpenedMedia, useMediaPreview } from '../../chat/media';
import { showDialog } from '../../components/dialog';
import { PlayIcon } from '../../components/PlayIcon';
import { usePressFeedback } from '../../components/ui';
import { dateLocale, t } from '../../i18n';
import { LiquidFill } from '../../components/liquid';
import { EmptyState } from '../../components/EmptyState';
import { DURATION, EASE, enterUp, morph, spring, timing } from '../../motion';
import { createStyles, fixed, radius, spacing, useColors } from '../../theme';
import { haptics } from '../../haptics';
import { browsable, loadViewerMedia, MediaViewer, Viewing } from '../chat/components/MediaViewer';
import { dayLabel } from '../chat/format';

type ViewRef = ComponentRef<typeof View>;

const COLUMNS = 3;
// Planche 13 : pincer la grille passe de 3 à 5 colonnes, écarter revient à 3.
const DENSE_COLUMNS = 5;
const PINCH_IN = 0.8;
const PINCH_OUT = 1.2;
const GAP = 3;
// Appui long avant que glisser sélectionne (le défilement garde les glissés plus rapides).
const DRAG_SELECT_MS = 350;
const APPEAR_MS = 220;
// Cascade d'apparition : seulement les premières cases (et lignes de fichiers), 25 ms d'écart.
const CASCADE = 12;
const CASCADE_STEP = 25;

export type Kind = 'media' | 'files';

// Apparition d'une case : fondu et échelle 0,94 → 1, après `delay`.
function tileIn(delay: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    const run = (value: number) => withDelay(delay, withTiming(value, { duration: 240, easing: EASE, reduceMotion: ReduceMotion.System }));
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0.94 }] },
      animations: { opacity: run(1), transform: [{ scale: run(1) }] },
    };
  };
}

// L'extension affichée dans la pastille d'un fichier (PDF, ZIP…).
function extension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1, dot + 5).toUpperCase() : '';
}

// Sélection (appui long dans la galerie) : la case rétrécit un peu et une coche lilas s'allume.
function useSelectedStyle(selected: boolean) {
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.set(timing(selected ? 1 : 0, DURATION.small));
  }, [selected, on]);
  const shrink = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.08 * on.get() }] }));
  const mark = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ scale: 0.6 + 0.4 * on.get() }] }));
  return { shrink, mark };
}

function SelectMark({ style, selecting }: { style: ReturnType<typeof useSelectedStyle>['mark']; selecting: boolean }) {
  const styles = useStyles();
  return (
    <>
      {selecting && <View pointerEvents="none" style={styles.markEmpty} />}
      <Reanimated.View pointerEvents="none" style={[styles.markOn, style]}>
        <Check size={12} color={fixed.black} strokeWidth={3} />
      </Reanimated.View>
    </>
  );
}

// Une case de la grille : la photo, ou l'image de la vidéo avec la petite icône de lecture arrondie.
function Tile({ message, size, index, onOpen, selection }: { message: Message; size: number; index: number; onOpen: (message: Message, view: ViewRef | null) => void; selection?: SelectionProps }) {
  const colors = useColors();
  const styles = useStyles();
  const view = useRef<ViewRef>(null);
  // Photo déchiffrée ou miniature de la vidéo (lot 2.3).
  const poster = useMediaPreview(message);
  const appear = useSharedValue(0);
  const imageStyle = useAnimatedStyle(() => ({ opacity: appear.get() }));
  const selected = !!selection?.selected.has(message.id);
  const selecting = !!selection && selection.selected.size > 0;
  const { shrink, mark } = useSelectedStyle(selected);

  return (
    <Reanimated.View entering={index < CASCADE ? tileIn(index * CASCADE_STEP) : undefined}>
      <Pressable
        ref={view}
        onPress={() => (selecting ? selection.onToggle(message) : onOpen(message, view.current))}
        onLongPress={selection ? () => selection.onLongPress(message) : undefined}
        delayLongPress={320}
        accessibilityState={selecting ? { selected } : undefined}
        style={{ width: size, height: size }}
      >
        <Reanimated.View style={[StyleSheet.absoluteFill, shrink]}>
        <View style={styles.tileBackground} />
        {poster && (
          <Reanimated.Image
            source={{ uri: poster }}
            style={[styles.tileImage, imageStyle]}
            resizeMode="cover"
            onLoad={() => appear.set(timing(1, APPEAR_MS))}
          />
        )}
        {message.kind === 'video' && (
          <View style={styles.play}>
            <PlayIcon size={10} color={colors.onMedia} />
          </View>
        )}
        </Reanimated.View>
        <SelectMark style={mark} selecting={selecting} />
      </Pressable>
    </Reanimated.View>
  );
}

// Un sous-filtre (« Photos et vidéos », « Fichiers ») : carré au repos, il s'arrondit et se remplit une fois choisi.
function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const feedback = usePressFeedback();
  const progress = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    progress.set(morph(on ? 1 : 0));
  }, [on, progress]);
  const { textMuted } = colors;
  const chipStyle = useAnimatedStyle(() => ({ borderRadius: 10 + 9 * progress.get() }));
  const fillStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const labelStyle = useAnimatedStyle(() => ({ color: interpolateColor(progress.get(), [0, 1], [textMuted, fixed.white]) }));
  return (
    <Pressable onPress={onPress} onPressIn={feedback.onPressIn} onPressOut={feedback.onPressOut} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Reanimated.View style={[styles.chip, chipStyle, feedback.style]}>
        <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fillStyle]}>{on && <LiquidFill sheen seed={label.length} />}</Reanimated.View>
        <Reanimated.Text style={[styles.chipLabel, labelStyle]}>{label}</Reanimated.Text>
      </Reanimated.View>
    </Pressable>
  );
}

// Une ligne de fichier, sélectionnable comme les cases.
function FileRow({ message, index, now, locale, onOpen, selection }: { message: Message; index: number; now: number; locale: string; onOpen: (message: Message) => void; selection?: SelectionProps }) {
  const styles = useStyles();
  const selected = !!selection?.selected.has(message.id);
  const selecting = !!selection && selection.selected.size > 0;
  const { shrink, mark } = useSelectedStyle(selected);
  return (
    <Reanimated.View entering={index < CASCADE ? enterUp(8, 240, index * CASCADE_STEP) : undefined}>
      <Pressable
        onPress={() => (selecting ? selection.onToggle(message) : onOpen(message))}
        onLongPress={selection ? () => selection.onLongPress(message) : undefined}
        delayLongPress={320}
        accessibilityState={selecting ? { selected } : undefined}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <Reanimated.View style={[styles.file, selected && styles.fileSelected, shrink]}>
          <View style={styles.fileIcon}>
            <Text style={styles.fileExt} numberOfLines={1}>{extension(message.text)}</Text>
          </View>
          <View style={styles.fileText}>
            <Text style={styles.fileName} numberOfLines={1}>{message.text}</Text>
            <Text style={styles.fileMeta} numberOfLines={1}>
              {[
                message.mine ? t('contact.envoye') : t('contact.recu'),
                message.file_size ? formatSize(message.file_size) : null,
                dayLabel(message.created_at, now, locale),
              ].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {selecting && (
            <View style={styles.fileMark}>
              <SelectMark style={mark} selecting />
            </View>
          )}
        </Reanimated.View>
      </Pressable>
    </Reanimated.View>
  );
}

// La sélection, tenue par l'écran qui affiche la grille (galerie Médias) : un appui long sélectionne,
// puis chaque appui ajoute ou retire.
// onAdd : planche 13, appui long puis glisser sur plusieurs vignettes, chacune se coche au passage.
export type SelectionProps = { selected: Set<string>; onToggle: (message: Message) => void; onLongPress: (message: Message) => void; onAdd?: (message: Message) => void };

export function useMediaSelection() {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const toggle = (message: Message) => {
    haptics.select();
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(message.id)) next.delete(message.id);
      else next.add(message.id);
      return next;
    });
  };
  const longPress = (message: Message) => {
    haptics.action();
    setSelected((current) => new Set(current).add(message.id));
  };
  const latest = useRef(selected);
  latest.current = selected;
  const add = (message: Message) => {
    if (latest.current.has(message.id)) return;
    haptics.tick();
    latest.current = new Set(latest.current).add(message.id);
    setSelected(latest.current);
  };
  return { selected, clear: () => setSelected(new Set()), props: { selected, onToggle: toggle, onLongPress: longPress, onAdd: add } satisfies SelectionProps };
}

// L'onglet « Médias » du profil d'un contact : photos et vidéos envoyées et reçues, puis les fichiers.
// Les messages sont lus par ContactScreen (le nombre s'affiche dans l'onglet).
// fixedKind : la sorte imposée de l'extérieur (écran Médias de Nébula, qui a ses propres onglets) ; les
// pastilles disparaissent alors.
export function ContactMedia({ messages, fixedKind, selection }: { messages: Message[]; fixedKind?: Kind; selection?: SelectionProps }) {
  const styles = useStyles();
  const [chosenKind, setKind] = useState<Kind>('media');
  const kind = fixedKind ?? chosenKind;
  const [viewing, setViewing] = useState<Viewing | null>(null);
  // Les médias déchiffrés pour la grille sont effacés du cache en quittant la fiche (lot 2.3).
  useEffect(() => retainOpenedMedia(), []);
  const media = messages.filter((message) => message.kind === 'image' || message.kind === 'video');
  const files = messages.filter((message) => message.kind === 'file');
  // Mesurée sur la grille elle-même, arrondie vers le bas : trois cases tiennent toujours sur une ligne
  // (avec la largeur de l'écran, un arrondi en trop renvoyait la troisième à la ligne).
  const [gridWidth, setGridWidth] = useState(0);
  const [columns, setColumns] = useState(COLUMNS);
  const tileSize = Math.floor((gridWidth - GAP * (columns - 1)) / columns);
  // La grille suit les doigts en direct (léger), puis se replace au nouveau nombre de colonnes avec un tic.
  const pinch = useSharedValue(1);
  const changeColumns = (next: number) => {
    setColumns((current) => {
      if (current !== next) haptics.tick();
      return next;
    });
  };
  const pinchGesture = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      pinch.set(Math.min(1.15, Math.max(0.85, 1 + (event.scale - 1) * 0.5)));
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.scale < PINCH_IN) scheduleOnRN(changeColumns, DENSE_COLUMNS);
      else if (event.scale > PINCH_OUT) scheduleOnRN(changeColumns, COLUMNS);
    },
    onFinalize: () => {
      'worklet';
      pinch.set(spring(1, 'doux'));
    },
  });
  const pinchStyle = useAnimatedStyle(() => ({ transform: [{ scale: pinch.get() }] }));

  // Glisser pour sélectionner : après un appui long, la vignette sous le doigt se coche au passage.
  const dragLast = useRef(-1);
  const dragAt = (x: number, y: number) => {
    if (!selection?.onAdd || tileSize <= 0) return;
    const step = tileSize + GAP;
    const col = Math.floor(x / step);
    const row = Math.floor(y / step);
    if (col < 0 || col >= columns || row < 0) return;
    const index = row * columns + col;
    if (index === dragLast.current || index >= media.length) return;
    dragLast.current = index;
    selection.onAdd(media[index]);
  };
  const dragGesture = usePanGesture({
    enabled: !!selection?.onAdd,
    activateAfterLongPress: DRAG_SELECT_MS,
    runOnJS: true,
    onActivate: (event) => {
      dragLast.current = -1;
      dragAt(event.x, event.y);
    },
    onUpdate: (event) => dragAt(event.x, event.y),
  });
  const gridGesture = useSimultaneousGestures(pinchGesture, dragGesture);

  const openMedia = (message: Message, view: ViewRef | null) => {
    view?.measureInWindow(async (x, y, width, height) => {
      try {
        // Galerie : toutes les photos et vidéos de la grille se parcourent en glissant.
        const items = media.filter(browsable);
        setViewing({ message, rect: { x, y, width, height }, ...(await loadViewerMedia(message)), items, load: loadViewerMedia });
      } catch (e) {
        showDialog(t('chat.ouvertureImpossible'), String(e));
      }
    });
  };

  const openFile = async (message: Message) => {
    try {
      const copy = new FsFile(await exportCopy(message.file_uri ?? '', message.text));
      const mimeType = message.file_mime ?? undefined;
      if (await copy.canPreview({ mimeType })) await copy.preview({ title: message.text, mimeType });
      else await Sharing.shareAsync(copy.uri, { mimeType, dialogTitle: message.text });
    } catch (e) {
      showDialog(t('chat.ouvertureImpossible'), String(e));
    }
  };

  const shown = kind === 'media' ? media : files;
  const now = Date.now();
  const locale = dateLocale();

  return (
    <View>
      {!fixedKind && <View style={styles.kinds}>
        <Chip label={t('contact.filtrePhotosVideos')} on={kind === 'media'} onPress={() => setKind('media')} />
        <Chip label={t('contact.filtreFichiers')} on={kind === 'files'} onPress={() => setKind('files')} />
      </View>}
      <Reanimated.View key={kind} entering={enterUp(10, 240)}>
        {shown.length === 0 ? (
          <EmptyState label={kind === 'media' ? t('contact.aucunMedia') : t('contact.aucunFichier')} />
        ) : kind === 'media' ? (
          <GestureDetector gesture={gridGesture}>
            <Reanimated.View style={[styles.grid, pinchStyle]} onLayout={({ nativeEvent }) => setGridWidth(nativeEvent.layout.width)}>
              {tileSize > 0 && media.map((message, index) => (
                <Tile key={message.id} message={message} size={tileSize} index={index} onOpen={openMedia} selection={selection} />
              ))}
            </Reanimated.View>
          </GestureDetector>
        ) : (
          <View style={styles.files}>
            {files.map((message, index) => (
              <FileRow key={message.id} message={message} index={index} now={now} locale={locale} onOpen={openFile} selection={selection} />
            ))}
          </View>
        )}
      </Reanimated.View>
      {viewing && <MediaViewer viewing={viewing} onClose={() => setViewing(null)} />}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  kinds: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: 12,
  },
  chip: {
    height: 34,
    paddingHorizontal: 14,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  // La grille va d'un bord à l'autre de l'écran, cases serrées.
  grid: {
    marginHorizontal: -spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: GAP,
    rowGap: GAP,
  },
  tileBackground: {
    ...({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const),
    backgroundColor: colors.surface,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  play: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  files: {
    gap: spacing.sm,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  fileIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileExt: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.signatureStrong,
  },
  fileText: {
    flex: 1,
  },
  fileName: {
    fontSize: 15,
    color: colors.text,
  },
  fileMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.6,
  },
  fileSelected: {
    backgroundColor: colors.border,
  },
  fileMark: {
    width: 34,
    height: 34,
  },
  markEmpty: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: fixed.white,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  markOn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: fixed.lilac,
  },
}));
