import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Reanimated, { interpolateColor, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { morph } from '../motion';
import { createStyles, fixed, radius, useColors } from '../theme';
import { toneMid } from '../tones';

const TRACK_WIDTH = 46;
const TRACK_HEIGHT = 28;
const THUMB = 22;
// Course du rond : la piste moins le rond, sa marge intérieure (2) et sa bordure (1) de chaque côté.
const TRAVEL = TRACK_WIDTH - THUMB - 6;
// La tache de couleur, dessinée grande puis réduite : ses bords restent nets.
const SPREAD = TRACK_WIDTH * 2;

// Interrupteur : la boule glisse et la couleur se répand depuis elle jusqu'à remplir la piste (planche
// « Boutons vivants »), sur le fil natif, sans rebond.
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (value: boolean) => void; label: string }) {
  const colors = useColors();
  const styles = useStyles();
  const on = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    on.set(morph(value ? 1 : 0));
  }, [value, on]);

  const offTrack = colors.elevatedActive;
  const offBorder = colors.border;
  const offThumb = colors.scheme === 'dark' ? colors.textMuted : fixed.white;

  // La tache part de la boule et la suit : ronde au départ, plus large que la piste à la fin.
  const spreadStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, on.get() * 4),
    transform: [{ translateX: on.get() * TRAVEL }, { scale: (THUMB + on.get() * (TRACK_WIDTH * 2 - THUMB)) / SPREAD }],
  }));
  const thumbStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.get(), [0, 1], [offThumb, fixed.white]),
    transform: [{ translateX: on.get() * TRAVEL }],
  }));

  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
    >
      <View style={[styles.track, { backgroundColor: offTrack, borderColor: offBorder }]}>
        <Reanimated.View style={[styles.spread, spreadStyle]} />
        <Reanimated.View style={[styles.thumb, thumbStyle]} />
      </View>
    </Pressable>
  );
}

const useStyles = createStyles(() => ({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: radius.full,
    padding: 2,
    borderWidth: 1,
    overflow: 'hidden',
  },
  spread: {
    position: 'absolute',
    left: 2 + THUMB / 2 - SPREAD / 2,
    top: 2 + THUMB / 2 - SPREAD / 2,
    width: SPREAD,
    height: SPREAD,
    borderRadius: SPREAD / 2,
    backgroundColor: toneMid('violet'),
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.full,
    boxShadow: '0px 1px 3px rgba(0, 0, 0, 0.25)',
  },
}));
