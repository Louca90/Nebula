import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Reanimated from 'react-native-reanimated';
import { MapPin, Music } from 'lucide-react-native';

import { getPartnerKey } from '../../chat/database';
import { geoLink } from '../../chat/location';
import { Equalizer } from '../../components/Equalizer';
import { nearestCity } from '../../components/editor/cities';
import { partnerLocation } from '../../couple/partnerNow';
import { t } from '../../i18n';
import { log } from '../../log';
import { MiniMap } from '../../map/MiniMap';
import { enterUp } from '../../motion';
import { isListeningNow, useMusic } from '../../music/spotify';
import { createStyles, fixed, spacing } from '../../theme';
import { relativeTime } from '../home/listFormat';

const MAP_HEIGHT = 120;

// Nébula : sur sa fiche, « En ce moment » : où il est (sa position partagée, sur une petite carte) et ce
// qu'il écoute (pochette, titre, artiste, barres qui bougent). Rien à montrer : la carte n'apparaît pas.
export function PartnerNowCard({ contactKey, name }: { contactKey: string; name: string }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { theirs } = useMusic();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const location = partnerLocation(contactKey, now);
  const track = getPartnerKey() === contactKey ? theirs : null;
  const listening = isListeningNow(track, now);
  if (!location && !track) return null;
  const mapWidth = Math.round(width - spacing.md * 2);
  const city = location ? nearestCity(location) : null;

  return (
    <Reanimated.View entering={enterUp(8, 260)} style={styles.card}>
      <Text style={styles.title}>{t('enCeMoment.titre')}</Text>
      {location && (
        <Pressable onPress={() => Linking.openURL(geoLink(location)).catch((e) => log.warn('position', e))} accessibilityRole="button" accessibilityLabel={t('enCeMoment.position')}>
          <MiniMap latitude={location.latitude} longitude={location.longitude} width={mapWidth} height={MAP_HEIGHT} live={!location.once} />
          <View style={styles.row}>
            <MapPin size={16} color={fixed.lilac} strokeWidth={1.8} />
            <Text style={styles.detail} numberOfLines={1}>
              {city ? `${city} · ${relativeTime(location.at, now)}` : relativeTime(location.at, now)}
            </Text>
          </View>
        </Pressable>
      )}
      {track && (
        <Pressable
          onPress={() => track.url && Linking.openURL(track.url).catch((e) => log.warn('spotify', e))}
          accessibilityRole="button"
          accessibilityLabel={`${track.title}, ${track.artist}`}
          style={({ pressed }) => [styles.music, !!location && styles.divider, pressed && styles.pressed]}
        >
          {track.art ? (
            <Image source={{ uri: track.art }} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.coverEmpty]}>
              <Music size={24} color={fixed.lilac} strokeWidth={1.8} />
            </View>
          )}
          <View style={styles.flex}>
            <Text style={styles.label} numberOfLines={1}>
              {listening ? t('musique.ecoute', { nom: name }) : `${t('musique.aEcoute', { nom: name })} · ${relativeTime(track.at, now)}`}
            </Text>
            <Text style={styles.trackTitle} numberOfLines={1}>{track.title}</Text>
            <Text style={styles.detail} numberOfLines={1}>{track.artist}</Text>
          </View>
          {listening && <Equalizer size={16} />}
        </Pressable>
      )}
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    borderRadius: 18,
    backgroundColor: fixed.card,
    overflow: 'hidden',
  },
  title: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    fontSize: 13,
    fontWeight: '600',
    color: fixed.mutedLight,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  music: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  cover: {
    width: 64,
    height: 64,
    borderRadius: 10,
  },
  coverEmpty: {
    backgroundColor: colors.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  label: {
    fontSize: 12,
    color: fixed.mutedLight,
  },
  trackTitle: {
    marginTop: 2,
    fontSize: 16,
    fontWeight: '700',
    color: fixed.white,
  },
  detail: {
    marginTop: 2,
    fontSize: 13,
    color: fixed.mutedLight,
  },
}));
