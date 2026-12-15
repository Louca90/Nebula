import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { EASE, spring } from '../../../motion';
import { ArrowLeft } from 'lucide-react-native';

import { searchMessages } from '../../../chat/database';
import { MessageHitRow } from '../../../components/MessageHits';
import { SearchField } from '../../../components/SearchField';
import { IconButton, useInsets } from '../../../components/ui';
import { t } from '../../../i18n';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { createStyles, motion, spacing, useColors } from '../../../theme';

type Props = {
  contactKey: string;
  name: string;
  onClose: () => void;
  // Le message choisi : la conversation s'y rend.
  onPick: (id: string) => void;
};

// Recherche dans la conversation (lot 4.1) : par-dessus l'écran, en fondu. Un appui sur un résultat
// referme la recherche et rejoint le message.
export function ChatSearch({ contactKey, name, onClose, onPick }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { top } = useInsets();
  const [query, setQuery] = useState('');
  const opacity = useSharedValue(0);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  // La barre se déroule depuis la droite (là où était le menu) : le champ s'allonge, puis le retour apparaît.
  const reveal = useSharedValue(0);
  const barStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, reveal.get() * 2), transform: [{ translateX: (1 - reveal.get()) * 48 }, { scaleX: 0.55 + 0.45 * reveal.get() }] }));
  const backStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, reveal.get() * 2 - 1), transform: [{ translateX: (1 - reveal.get()) * -12 }] }));
  const hits = useMemo(() => searchMessages(query, contactKey), [query, contactKey]);

  useEffect(() => {
    opacity.set(withTiming(1, { duration: motion.small, easing: EASE }));
    reveal.set(spring(1, 'doux'));
  }, [opacity, reveal]);

  const close = (then?: () => void) => {
    opacity.set(withTiming(0, { duration: motion.small, easing: EASE }));
    reveal.set(withTiming(0, { duration: motion.small, easing: EASE }));
    setTimeout(() => {
      onClose();
      then?.();
    }, motion.small);
  };
  useBackInterceptor(true, () => close());

  return (
    <Reanimated.View style={[StyleSheet.absoluteFill, styles.overlay, { paddingTop: top }, fade]}>
      <View style={styles.bar}>
        <Reanimated.View style={backStyle}>
          <IconButton onPress={() => close()} label={t('commun.retour')}>
            <ArrowLeft size={24} color={colors.text} strokeWidth={1.75} />
          </IconButton>
        </Reanimated.View>
        <Reanimated.View style={[styles.field, styles.fieldOrigin, barStyle]}>
          <SearchField value={query} onChange={setQuery} placeholder={t('recherche.dansConversation')} autoFocus />
        </Reanimated.View>
      </View>
      <FlatList
        data={hits}
        keyExtractor={(hit) => hit.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={query.trim() ? <Text style={styles.empty}>{t('recherche.aucun')}</Text> : undefined}
        renderItem={({ item }) => <MessageHitRow hit={item} name={name} query={query} onPress={() => close(() => onPick(item.id))} />}
      />
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  overlay: {
    backgroundColor: colors.background,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingLeft: spacing.md,
  },
  field: {
    flex: 1,
    marginLeft: -spacing.sm,
  },
  fieldOrigin: {
    transformOrigin: 'right center',
  },
  empty: {
    padding: spacing.lg,
    fontSize: 15,
    color: colors.textMuted,
    textAlign: 'center',
  },
}));
