import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withDelay } from 'react-native-reanimated';

import { spring, timing } from '../../motion';
import { fixed, textSheet } from '../../theme';
import { arcOffsets } from './arc';

const ITEM = 50;

function Item({ emoji, index, x, y, on }: { emoji: string; index: number; x: number; y: number; on: boolean }) {
  const out = useSharedValue(0);
  const grow = useSharedValue(1);
  useEffect(() => {
    out.set(withDelay(index * 30, spring(1, 'souple')));
  }, [index, out]);
  useEffect(() => {
    grow.set(spring(on ? 1.4 : 1, 'vif'));
  }, [on, grow]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, out.get() * 1.5),
    transform: [{ translateX: x * out.get() }, { translateY: y * out.get() }, { scale: grow.get() * (0.4 + 0.6 * Math.min(1, out.get())) }],
  }));
  return (
    <Reanimated.View style={[styles.item, on && styles.itemOn, style]}>
      <Text style={styles.emoji}>{emoji}</Text>
    </Reanimated.View>
  );
}

// Planche 03 : appui long sur la carte du dernier message, quatre réactions en arc au-dessus du doigt.
// Le doigt glisse dessus sans se lever ; lâcher sur une réaction l'envoie, ailleurs annule.
export function ReactionArc({ x, y, emojis, selected }: { x: number; y: number; emojis: readonly string[]; selected: number | null }) {
  const veil = useSharedValue(0);
  useEffect(() => {
    veil.set(timing(1, 140));
  }, [veil]);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));
  const offsets = arcOffsets(emojis.length);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Reanimated.View style={[StyleSheet.absoluteFill, styles.veil, veilStyle]} />
      <View style={[styles.anchor, { left: x - ITEM / 2, top: y - ITEM / 2 }]}>
        {emojis.map((emoji, index) => (
          <Item key={emoji} emoji={emoji} index={index} x={offsets[index].x} y={offsets[index].y} on={selected === index} />
        ))}
      </View>
    </View>
  );
}

const styles = textSheet({
  veil: { backgroundColor: fixed.scrim },
  anchor: { position: 'absolute', width: ITEM, height: ITEM },
  item: {
    position: 'absolute',
    width: ITEM,
    height: ITEM,
    borderRadius: ITEM / 2,
    backgroundColor: fixed.cardSolid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemOn: { backgroundColor: fixed.lilac },
  emoji: { fontSize: 24 },
});
