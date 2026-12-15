import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Heart, Music, Play } from 'lucide-react-native';

import { Message } from '../../../chat/database';
import { log } from '../../../log';
import { t } from '../../../i18n';
import type { MusicShare } from '../../../music/share';
import { BubblePalette, fixed } from '../../../theme';

const ART = 64;

// Planche 11 : un morceau aimé ou envoyé, en carte dans la conversation. Pochette (et petit cœur dessus
// pour un « j'aime »), qui l'a fait, titre, artiste ; le bouton lecture l'ouvre dans Spotify.
export function MusicContent({ message, share, name, palette, onLongPress }: { message: Message; share: MusicShare; name: string; palette: BubblePalette; onLongPress?: () => void }) {
  const mine = message.mine === 1;
  const label = share.like ? (mine ? t('musique.carteAimeMoi') : t('musique.carteAimeSien', { nom: name })) : mine ? t('musique.carteEnvoiMoi') : t('musique.carteEnvoiSien', { nom: name });
  const play = share.url ? () => Linking.openURL(share.url!).catch((e) => log.warn('spotify', e)) : undefined;
  return (
    <View style={styles.row}>
      <View>
        {share.art ? (
          <Image source={{ uri: share.art }} style={styles.art} />
        ) : (
          <View style={[styles.art, styles.artEmpty]}>
            <Music size={24} color={fixed.lilac} strokeWidth={1.8} />
          </View>
        )}
        {share.like && (
          <View style={styles.badge}>
            <Heart size={13} color={fixed.white} fill={fixed.white} strokeWidth={1.5} />
          </View>
        )}
      </View>
      <View style={styles.text}>
        <Text style={[styles.label, { color: palette.muted }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.title, { color: palette.text }]} numberOfLines={2}>
          {share.title}
        </Text>
        <Text style={[styles.artist, { color: palette.muted }]} numberOfLines={1}>
          {share.artist}
        </Text>
      </View>
      {play && (
        <Pressable
          onPress={play}
          onLongPress={onLongPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('musique.ecouterSpotify')}
          style={[styles.play, { backgroundColor: palette.text }]}
        >
          <Play size={16} color={palette.background} fill={palette.background} strokeWidth={1.5} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 230, maxWidth: 280, paddingVertical: 2 },
  art: { width: ART, height: ART, borderRadius: 12 },
  artEmpty: { backgroundColor: fixed.cardSolid, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: fixed.heart,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: fixed.cardSolid,
  },
  text: { flex: 1, gap: 1 },
  label: { fontSize: 12 },
  title: { fontSize: 15, fontWeight: '700' },
  artist: { fontSize: 13 },
  play: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
