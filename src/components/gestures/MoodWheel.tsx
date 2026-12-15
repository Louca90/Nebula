import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withDelay, type SharedValue } from 'react-native-reanimated';

import { MOODS, MoodId } from '../../couple/mood';
import { wheelOffset } from '../../couple/moodWheel';
import { t } from '../../i18n';
import { spring, timing } from '../../motion';
import { fixed } from '../../theme';
import { MoodIcon } from '../MoodIcon';

const ITEM = 52;
const STAGGER_MS = 30;

function WheelItem({ mood, index, hovered }: { mood: MoodId; index: number; hovered: boolean }) {
  // Sortie depuis le doigt, une humeur après l'autre (ressort rebond).
  const out = useSharedValue(0);
  const grow = useSharedValue(1);
  useEffect(() => {
    out.set(withDelay(index * STAGGER_MS, spring(1, 'rebond')));
  }, [index, out]);
  useEffect(() => {
    grow.set(spring(hovered ? 1.4 : 1, 'vif'));
  }, [hovered, grow]);
  const { x, y } = wheelOffset(index, MOODS.length);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, out.get() * 1.5),
    transform: [{ translateX: x * out.get() }, { translateY: y * out.get() }, { scale: grow.get() * (0.4 + 0.6 * Math.min(1, out.get())) }],
  }));
  return (
    <Reanimated.View style={[styles.item, hovered && styles.itemOn, style]}>
      <MoodIcon mood={mood} size={22} color={hovered ? fixed.onSignatureSoft : fixed.lilac} />
    </Reanimated.View>
  );
}

function Veil({ shown }: { shown: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil, style]} />;
}

// Planche 08 : la roue des humeurs, autour du doigt. Elle ne capte aucun toucher : c'est le geste
// (appui long puis glisser) de la ligne Humeur qui la pilote.
export function MoodWheel({ x, y, hovered }: { x: number; y: number; hovered: MoodId | null }) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(timing(1, 160));
  }, [shown]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Veil shown={shown} />
      <View style={[styles.center, { left: x - ITEM / 2, top: y - ITEM / 2 }]}>
        {MOODS.map((mood, index) => (
          <WheelItem key={mood} mood={mood} index={index} hovered={hovered === mood} />
        ))}
      </View>
      <View style={[styles.labelWrap, { top: y - 14 }]}>
        <Text style={styles.label}>{hovered ? t(`humeur.${hovered}`) : ''}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  veil: {
    backgroundColor: fixed.scrim,
  },
  center: {
    position: 'absolute',
    width: ITEM,
    height: ITEM,
  },
  item: {
    position: 'absolute',
    width: ITEM,
    height: ITEM,
    borderRadius: ITEM / 2,
    backgroundColor: fixed.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemOn: {
    backgroundColor: fixed.lilac,
  },
  labelWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: fixed.white,
  },
});
