import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withDelay } from 'react-native-reanimated';

import { spring, timing } from '../../motion';
import { fixed, textSheet } from '../../theme';
import { railHeight } from './rail';

const STOP_STAGGER_MS = 30;

function Stop({ label, index, on }: { label: string; index: number; on: boolean }) {
  const out = useSharedValue(0);
  const grow = useSharedValue(1);
  useEffect(() => {
    out.set(withDelay(index * STOP_STAGGER_MS, spring(1, 'souple')));
  }, [index, out]);
  useEffect(() => {
    grow.set(spring(on ? 1.15 : 1, 'vif'));
  }, [on, grow]);
  const rise = railHeight(index);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, out.get() * 1.5),
    transform: [{ translateY: -rise * out.get() }, { scale: grow.get() }],
  }));
  return (
    <Reanimated.View style={[styles.stop, on && styles.stopOn, style]}>
      <Text style={[styles.stopLabel, on && styles.stopLabelOn]} numberOfLines={1}>
        {label}
      </Text>
    </Reanimated.View>
  );
}

// Planche 06 : le rail sort du bouton Position. Le doigt monte, chaque cran grossit et vibre ;
// lâcher sur un cran partage, lâcher sur le bouton annule. Il ne capte aucun toucher.
export function PositionRail({ x, y, labels, selected }: { x: number; y: number; labels: string[]; selected: number | null }) {
  const veil = useSharedValue(0);
  useEffect(() => {
    veil.set(timing(1, 160));
  }, [veil]);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Reanimated.View style={[StyleSheet.absoluteFill, styles.veil, veilStyle]} />
      <View style={[styles.anchor, { left: x - 70, top: y - 22 }]}>
        <View style={[styles.track, { height: railHeight(labels.length - 1) + 22 }]} />
        {labels.map((label, index) => (
          <Stop key={label} label={label} index={index} on={selected === index} />
        ))}
      </View>
    </View>
  );
}

const styles = textSheet({
  veil: {
    backgroundColor: fixed.scrim,
  },
  anchor: {
    position: 'absolute',
    width: 140,
    height: 44,
    alignItems: 'center',
  },
  track: {
    position: 'absolute',
    bottom: 22,
    width: 4,
    borderRadius: 2,
    backgroundColor: fixed.railTrack,
  },
  stop: {
    position: 'absolute',
    top: 0,
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: fixed.cardSolid,
    justifyContent: 'center',
  },
  stopOn: {
    backgroundColor: fixed.lilac,
  },
  stopLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: fixed.white,
  },
  stopLabelOn: {
    color: fixed.black,
  },
});
