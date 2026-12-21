import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Check, Heart } from 'lucide-react-native';

import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { spring } from '../../motion';
import { fixed } from '../../theme';

type Reply = { id: string; label?: string; heart?: boolean };
const REPLIES: Reply[] = [{ id: 'moi', label: t('nous.repMoiAussi') }, { id: 'arrive', label: t('nous.repJarrive') }, { id: 'coeur', heart: true }];

function Chip({ reply, onPress }: { reply: Reply; onPress: () => void }) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Reanimated.View style={style}>
      <Pressable
        onPressIn={() => scale.set(spring(0.92, 'vif'))}
        onPressOut={() => scale.set(spring(1, 'souple'))}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={reply.label ?? '❤️'}
        style={styles.chip}
      >
        {reply.heart ? <Heart size={16} color={fixed.heart} fill={fixed.heart} strokeWidth={1.5} /> : <Text style={styles.label}>{reply.label}</Text>}
      </Pressable>
    </Reanimated.View>
  );
}

// Planche 03 : sous la carte de son dernier message, trois réponses en un appui (« Moi aussi »,
// « J'arrive », un cœur). La pastille touchée part, et « Envoyé » s'affiche une seconde.
export function QuickReplies({ messageId, onText, onHeart }: { messageId: string; onText: (text: string) => void; onHeart: () => void }) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    setSent(false);
  }, [messageId]);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), 1000);
    return () => clearTimeout(timer);
  }, [sent]);
  const pick = (reply: Reply) => {
    haptics.thud();
    if (reply.heart) onHeart();
    else if (reply.label) onText(reply.label);
    setSent(true);
  };
  return (
    <View style={styles.row}>
      {sent ? (
        <Reanimated.View key="sent" entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={styles.sent}>
          <Check size={14} color={fixed.lilac} strokeWidth={2.2} />
          <Text style={styles.sentLabel}>{t('nous.repEnvoye')}</Text>
        </Reanimated.View>
      ) : (
        <Reanimated.View key="chips" entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={styles.chips}>
          {REPLIES.map((reply) => (
            <Chip key={reply.id} reply={reply} onPress={() => pick(reply)} />
          ))}
        </Reanimated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginTop: 8, marginHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: fixed.card, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '600', color: fixed.white },
  sent: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6 },
  sentLabel: { fontSize: 13, color: fixed.lilac, fontWeight: '600' },
});
