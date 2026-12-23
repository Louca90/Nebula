import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Reanimated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Ban, Check, ImageIcon, Layers } from 'lucide-react-native';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';

import { CHAT_BACKDROPS, PAGE_BACKDROPS, type PageBackground, type PageChoice, type PageId, PAGES, resolvePageBackdrop, setAllPagesBackdrop, setChatBackdrop, setPageBackdrop, useChatBackdrop, usePageSettings } from '../couple/backdrop';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { DURATION, timing } from '../motion';
import { CoverGlow } from '../light/parts';
import { createStyles, fixed } from '../theme';
import { Backdrop, type BackdropKind } from './nebula';
import { SettingRow, SettingsGroup } from './SettingsGroup';
import { Sheet } from './Sheet';

// Planche « Réglages » : des aperçus des fonds à grain ; celui choisi grandit et prend un anneau lilas.
// Deux choix sans image : « Par défaut » (le fond d'origine, ou celui de toutes les pages) et « Aucun ».
function Swatch({ kind, selected, onPress, width }: { kind: PageChoice | 'light'; selected: boolean; onPress: () => void; width?: number }) {
  const styles = useStyles();
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.set(timing(selected ? 1 : 0, DURATION.mascot));
  }, [selected, on]);
  const frame = useAnimatedStyle(() => ({ transform: [{ scale: 0.94 + 0.06 * on.get() }] }));
  const ring = useAnimatedStyle(() => ({ opacity: on.get() }));
  const label = choiceLabel(kind);
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={label} style={[styles.item, width ? { width, flex: 0 } : null]}>
      <Reanimated.View style={[styles.frame, frame]}>
        <Reanimated.View pointerEvents="none" style={[styles.ring, ring]} />
        <View style={[styles.tile, (kind === 'default' || kind === 'none') && styles.plain]}>
          {kind === 'default' ? (
            <Layers size={20} color={fixed.lilac} strokeWidth={1.8} />
          ) : kind === 'none' ? (
            <Ban size={20} color={fixed.mutedLight} strokeWidth={1.8} />
          ) : (
            <Fill kind={kind} />
          )}
        </View>
      </Reanimated.View>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const choiceLabel = (kind: PageChoice | 'light') =>
  kind === 'default' ? t('fondsPages.parDefaut') : kind === 'none' ? t('fondsPages.aucun') : kind === 'light' ? t('lumiere.fond') : t(`fonds.${kind}`);

// L'aperçu d'un fond : son image, ou la lumière de l'app.
const Fill = ({ kind }: { kind: BackdropKind | 'light' }) => (kind === 'light' ? <CoverGlow /> : <Backdrop kind={kind} />);

// Profil → Fond des conversations : les fonds défilent sur une ligne. Défilement de gesture-handler : il
// prend le glissé horizontal avant le geste qui change d'onglet (voir tabSwipeLock).
export function BackdropPicker() {
  const styles = useStyles();
  const current = useChatBackdrop();
  return (
    <GestureScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {(['light', ...CHAT_BACKDROPS] as const).map((kind) => (
        <Swatch
          key={kind}
          kind={kind}
          width={72}
          selected={kind === current}
          onPress={() => {
            if (kind === current) return;
            haptics.select();
            setChatBackdrop(kind);
          }}
        />
      ))}
    </GestureScrollView>
  );
}

// Le fond qu'afficherait un choix : « Par défaut » montre ce dont la page hérite (rien pour « Toutes
// les pages », où chaque page garde son fond d'origine).
type Editing = PageId | 'all';
const OPTIONS: PageChoice[] = ['default', 'none', ...PAGE_BACKDROPS];
const PHONE_W = 132;
const PHONE_H = 236;
const CARD_W = 64;
const CARD_H = 100;
const CARD_GAP = 12;

function shownBy(editing: Editing, choice: PageChoice, settings: ReturnType<typeof usePageSettings>): PageBackground | 'origin' {
  if (editing === 'all') return choice === 'default' ? 'origin' : choice === 'none' ? null : choice;
  return resolvePageBackdrop(editing, { ...settings, pages: { ...settings.pages, [editing]: choice } });
}

// L'aperçu : un petit téléphone avec le fond choisi, le titre de la page et quelques bulles.
function PhonePreview({ kind, title }: { kind: PageBackground | 'origin'; title: string }) {
  const styles = useStyles();
  return (
    <View style={styles.phone}>
      <Reanimated.View key={String(kind)} entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={styles.phoneFill}>
        {kind && kind !== 'origin' ? <Fill kind={kind} /> : <View style={styles.phoneBlack} />}
      </Reanimated.View>
      <Text style={styles.phoneTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.phoneBody}>
        <View style={[styles.bubble, styles.bubbleTheirs, { width: '62%' }]} />
        <View style={[styles.bubble, styles.bubbleMine, { width: '48%' }]} />
        <View style={[styles.bubble, styles.bubbleTheirs, { width: '70%' }]} />
      </View>
      {kind === 'origin' && (
        <View style={styles.originNote}>
          <Layers size={18} color={fixed.lilac} strokeWidth={1.8} />
          <Text style={styles.originText}>{t('fondsPages.origine')}</Text>
        </View>
      )}
    </View>
  );
}

// Une vignette du carrousel : en portrait comme l'écran ; « Par défaut » montre le fond hérité avec un
// badge, « Aucun » un écran noir.
function Card({ choice, shown, selected, onPress }: { choice: PageChoice; shown: PageBackground | 'origin'; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.set(timing(selected ? 1 : 0, DURATION.small));
  }, [selected, on]);
  const ring = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ scale: 0.96 + 0.04 * on.get() }] }));
  const label = choiceLabel(choice);
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={label} style={styles.card}>
      <View style={styles.cardFrame}>
        <View style={styles.cardTile}>
          {shown && shown !== 'origin' ? <Fill kind={shown} /> : <View style={styles.phoneBlack} />}
          {choice === 'default' && (
            <View style={styles.cardBadge}>
              <Layers size={14} color={fixed.white} strokeWidth={2} />
            </View>
          )}
          {choice === 'none' && (
            <View style={styles.cardCenter}>
              <Ban size={18} color={fixed.mutedLight} strokeWidth={1.8} />
            </View>
          )}
        </View>
        <Reanimated.View pointerEvents="none" style={[styles.cardRing, ring]}>
          <View style={styles.cardCheck}>
            <Check size={11} color={fixed.black} strokeWidth={3} />
          </View>
        </Reanimated.View>
      </View>
      <Text style={[styles.cardLabel, selected && styles.cardLabelOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function BackdropEditor({ editing, settings }: { editing: Editing; settings: ReturnType<typeof usePageSettings> }) {
  const styles = useStyles();
  const value = editing === 'all' ? settings.all : (settings.pages[editing] ?? 'default');
  const title = editing === 'all' ? t('fondsPages.toutes') : t(`fondsPages.${editing}`);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const { width } = useWindowDimensions();
  // Le choix actuel arrive au milieu du carrousel à l'ouverture.
  const centerOn = (choice: PageChoice, animated: boolean) => {
    const index = OPTIONS.indexOf(choice);
    list.current?.scrollTo({ x: Math.max(0, index * (CARD_W + CARD_GAP) - (width - CARD_W) / 2 + 20), animated });
  };
  const pick = (choice: PageChoice) => {
    if (choice === value) return;
    haptics.select();
    if (editing === 'all') setAllPagesBackdrop(choice);
    else setPageBackdrop(editing, choice);
    centerOn(choice, true);
  };
  const shown = shownBy(editing, value, settings);
  return (
    <View style={styles.editor}>
      <PhonePreview kind={shown} title={title} />
      <Text style={styles.current}>{choiceLabel(value)}</Text>
      <ScrollView
        ref={list}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carousel}
        onLayout={() => centerOn(value, false)}
      >
        {OPTIONS.map((choice) => (
          <Card key={choice} choice={choice} shown={shownBy(editing, choice, settings)} selected={choice === value} onPress={() => pick(choice)} />
        ))}
      </ScrollView>
    </View>
  );
}

// Réglages → Apparence → Fond des pages : un choix pour toutes les pages, puis une ligne par page qui
// peut l'emporter. Chaque ligne dit le fond qui s'affiche vraiment.
export function PageBackdropSettings() {
  const settings = usePageSettings();
  const [editing, setEditing] = useState<Editing | null>(null);
  const { height } = useWindowDimensions();
  const shownLabel = (kind: PageBackground) => (kind ? choiceLabel(kind) : t('fondsPages.aucun'));
  return (
    <>
      <SettingsGroup title={t('fondsPages.titre')}>
        <SettingRow icon={Layers} label={t('fondsPages.toutes')} detail={t('fondsPages.toutesAide')} value={choiceLabel(settings.all)} onPress={() => setEditing('all')} />
        {PAGES.map((page) => {
          const own = !!settings.pages[page] && settings.pages[page] !== 'default';
          return (
            <SettingRow
              key={page}
              icon={ImageIcon}
              label={t(`fondsPages.${page}`)}
              detail={own ? t('fondsPages.personnalise') : undefined}
              value={shownLabel(resolvePageBackdrop(page, settings))}
              onPress={() => setEditing(page)}
            />
          );
        })}
      </SettingsGroup>
      {editing && (
        <Sheet title={editing === 'all' ? t('fondsPages.toutes') : t(`fondsPages.${editing}`)} height={Math.min(520, height * 0.72)} onClose={() => setEditing(null)}>
          {() => <BackdropEditor editing={editing} settings={settings} />}
        </Sheet>
      )}
    </>
  );
}

const useStyles = createStyles(() => ({
  row: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  frame: {
    alignSelf: 'stretch',
    height: 84,
  },
  ring: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    bottom: -4,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: fixed.lilac,
  },
  tile: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  plain: {
    backgroundColor: fixed.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    color: fixed.mutedLight,
  },
  editor: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 4,
  },
  phone: {
    width: PHONE_W,
    height: PHONE_H,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: fixed.black,
  },
  phoneFill: {
    ...({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const),
  },
  phoneBlack: {
    flex: 1,
    backgroundColor: fixed.black,
  },
  phoneTitle: {
    marginTop: 22,
    marginHorizontal: 14,
    fontSize: 13,
    fontWeight: '700',
    color: fixed.white,
  },
  phoneBody: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: 7,
    padding: 12,
    paddingBottom: 18,
  },
  bubble: {
    height: 16,
    borderRadius: 8,
  },
  bubbleTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(185, 163, 227, 0.55)',
  },
  originNote: {
    ...({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const),
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  originText: {
    fontSize: 11,
    textAlign: 'center',
    color: fixed.mutedLight,
  },
  current: {
    marginTop: 12,
    marginBottom: 14,
    fontSize: 15,
    fontWeight: '600',
    color: fixed.white,
  },
  carousel: {
    gap: CARD_GAP,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 4,
  },
  card: {
    width: CARD_W,
    alignItems: 'center',
    gap: 6,
  },
  cardFrame: {
    width: CARD_W,
    height: CARD_H,
  },
  cardTile: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  cardBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  cardCenter: {
    ...({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const),
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardRing: {
    position: 'absolute',
    top: -3,
    left: -3,
    right: -3,
    bottom: -3,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: fixed.lilac,
  },
  cardCheck: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: fixed.lilac,
  },
  cardLabel: {
    fontSize: 11,
    color: fixed.mutedLight,
  },
  cardLabelOn: {
    color: fixed.white,
    fontWeight: '600',
  },
}));
