import { useEffect } from 'react';
import Reanimated, { interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence } from 'react-native-reanimated';

import { FilterSwatch } from '../../components/editor/FilterStrip';
import type { FilterId } from '../../components/editor/filters';
import { DURATION, timing } from '../../motion';
import { createMediaStyles, fixed } from '../../theme';

// Le dessin du déclencheur (les gestes et l'anneau de lumière restent dans CameraScreen) : un disque clair, ou le
// filtre choisi, qui se tasse puis revient à chaque prise. En vidéo, il rougit et devient un carré arrondi.
export const SHUTTER_SIZE = 80;
const CORE = 64;
// Le cœur se transforme par une échelle (fil natif, sans mise en page) : son arrondi est compté avant l'échelle.
const RECORD_SCALE = 0.5;
const RECORD_CORNER = 18;
const SHAPE_MS = 250;
const SQUASH = 0.82;
const SQUASH_IN_MS = 90;
const SQUASH_OUT_MS = 170;

type Props = {
  filming: boolean;
  recording: boolean;
  filter: FilterId;
  // Augmente à chaque photo : le cœur se tasse.
  shots: number;
};

export function ShutterFace({ filming, recording, filter, shots }: Props) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const tint = useSharedValue(filming ? 1 : 0);
  const shape = useSharedValue(recording ? 1 : 0);
  const squash = useSharedValue(1);

  useEffect(() => {
    tint.set(timing(filming ? 1 : 0, DURATION.small));
  }, [filming, tint]);

  useEffect(() => {
    shape.set(timing(recording ? 1 : 0, SHAPE_MS));
  }, [recording, shape]);

  useEffect(() => {
    if (!shots || reduced) return;
    squash.set(withSequence(timing(SQUASH, SQUASH_IN_MS), timing(1, SQUASH_OUT_MS)));
  }, [shots, reduced, squash]);

  const coreStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(tint.get(), [0, 1], [fixed.light.ink, fixed.light.recording]),
    borderRadius: interpolate(shape.get(), [0, 1], [CORE / 2, RECORD_CORNER]),
    transform: [{ scale: interpolate(shape.get(), [0, 1], [1, RECORD_SCALE]) * squash.get() }],
  }));
  const swatchStyle = useAnimatedStyle(() => ({ opacity: 1 - tint.get() }));

  return (
    <Reanimated.View pointerEvents="none" style={[styles.core, coreStyle]}>
      {/* Le filtre choisi se voit au cœur du déclencheur, comme une lentille sur Snap. */}
      {filter !== 'none' && (
        <Reanimated.View style={swatchStyle}>
          <FilterSwatch id={filter} size={CORE} flat />
        </Reanimated.View>
      )}
    </Reanimated.View>
  );
}

const useStyles = createMediaStyles(() => ({
  core: {
    width: CORE,
    height: CORE,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
