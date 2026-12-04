import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Ban, ImageIcon, Layers } from 'lucide-react-native';

import { CHAT_BACKDROPS, PAGE_BACKDROPS, type PageChoice, type PageId, PAGES, resolvePageBackdrop, setAllPagesBackdrop, setChatBackdrop, setPageBackdrop, useChatBackdrop, usePageSettings } from '../couple/backdrop';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { DURATION, timing } from '../motion';
import { createStyles, fixed } from '../theme';
import { Backdrop, type BackdropKind } from './nebula';
import { SettingRow, SettingsGroup } from './SettingsGroup';
import { Sheet } from './Sheet';

// Planche « Réglages » : des aperçus des fonds à grain ; celui choisi grandit et prend un anneau lilas.
// Deux choix sans image : « Par défaut » (le fond d'origine, ou celui de toutes les pages) et « Aucun ».
function Swatch({ kind, selected, onPress, width }: { kind: PageChoice; selected: boolean; onPress: () => void; width?: number }) {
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
            <Backdrop kind={kind} />
          )}
        </View>
      </Reanimated.View>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const choiceLabel = (kind: PageChoice) => (kind === 'default' ? t('fondsPages.parDefaut') : kind === 'none' ? t('fondsPages.aucun') : t(`fonds.${kind}`));

// Profil → Fond des conversations : les fonds défilent sur une ligne.
export function BackdropPicker() {
  const styles = useStyles();
  const current = useChatBackdrop();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {CHAT_BACKDROPS.map((kind) => (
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
    </ScrollView>
  );
}

// Une grille de choix, quatre par ligne (dans la feuille de choix d'une page).
function BackdropGrid({ options, value, onChange }: { options: PageChoice[]; value: PageChoice; onChange: (choice: PageChoice) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.grid}>
      {options.map((kind) => (
        <View key={kind} style={styles.cell}>
          <Swatch
            kind={kind}
            selected={kind === value}
            onPress={() => {
              if (kind === value) return;
              haptics.select();
              onChange(kind);
            }}
          />
        </View>
      ))}
    </View>
  );
}

// Réglages → Apparence → Fond des pages : un choix pour toutes les pages, puis une ligne par page qui
// peut l'emporter. Chaque ligne dit le fond qui s'affiche vraiment.
export function PageBackdropSettings() {
  const settings = usePageSettings();
  const [editing, setEditing] = useState<PageId | 'all' | null>(null);
  const shownLabel = (kind: BackdropKind | null) => (kind ? t(`fonds.${kind}`) : t('fondsPages.aucun'));
  return (
    <>
      <SettingsGroup title={t('fondsPages.titre')}>
        <SettingRow icon={Layers} label={t('fondsPages.toutes')} detail={t('fondsPages.toutesAide')} value={choiceLabel(settings.all)} onPress={() => setEditing('all')} />
        {PAGES.map((page) => (
          <SettingRow
            key={page}
            icon={ImageIcon}
            label={t(`fondsPages.${page}`)}
            value={settings.pages[page] && settings.pages[page] !== 'default' ? shownLabel(resolvePageBackdrop(page, settings)) : `${shownLabel(resolvePageBackdrop(page, settings))} · ${t('fondsPages.auto')}`}
            onPress={() => setEditing(page)}
          />
        ))}
      </SettingsGroup>
      {editing && (
        <Sheet title={editing === 'all' ? t('fondsPages.toutes') : t(`fondsPages.${editing}`)} onClose={() => setEditing(null)}>
          {() => (
            <BackdropGrid
              options={['default', 'none', ...PAGE_BACKDROPS]}
              value={editing === 'all' ? settings.all : (settings.pages[editing] ?? 'default')}
              onChange={(choice) => (editing === 'all' ? setAllPagesBackdrop(choice) : setPageBackdrop(editing, choice))}
            />
          )}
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
    paddingBottom: 8,
  },
  cell: {
    width: '25%',
    paddingHorizontal: 5,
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
}));
