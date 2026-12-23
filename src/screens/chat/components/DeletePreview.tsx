import { Image, StyleSheet, Text, View } from 'react-native';

import { describeMessage, type Message } from '../../../chat/database';
import { useMediaPreview } from '../../../chat/media';
import { textSheet } from '../../../theme';
import type { Palettes } from '../types';

// Le message qu'on s'apprête à supprimer : il flotte au-dessus de la fenêtre, de son côté de la conversation.
export function DeletePreview({ message, palettes }: { message: Message; palettes: Palettes }) {
  const mine = message.mine === 1;
  const palette = mine ? palettes.mine : palettes.theirs;
  const media = (message.kind === 'image' || message.kind === 'video') && !message.view_once;
  const poster = useMediaPreview(message);
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs, { backgroundColor: palette.background }, media && poster ? styles.picture : styles.words]}>
      {media && poster ? (
        <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <Text style={[styles.text, { color: palette.text }]} numberOfLines={5}>
          {message.kind === 'text' && !message.view_once ? message.text : describeMessage(message)}
        </Text>
      )}
    </View>
  );
}

const styles = textSheet({
  bubble: { maxWidth: '82%', borderRadius: 21, overflow: 'hidden' },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  words: { paddingVertical: 13, paddingHorizontal: 18 },
  picture: { width: 196, height: 124 },
  text: { fontSize: 18, lineHeight: 24 },
});
