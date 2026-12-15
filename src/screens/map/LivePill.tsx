import { useEffect } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { spring } from '../../motion';
import { fixed } from '../../theme';

// Le temps restant d'un partage, en clair : « 42 min », « 3 h 05 ».
export function remainingLabel(ms: number) {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

const AWAY = 0.4;

// Planche 06 : en haut de la carte, la pastille verte de mon partage en direct. Son point bat, elle
// compte le temps restant ; un revers vers la droite la jette hors de l'écran et arrête le partage.
export function LivePill({ until, open, now, onStop }: { until: number; open: boolean; now: number; onStop: () => void }) {
  const { width } = useWindowDimensions();
  const beat = useSharedValue(1);
  const x = useSharedValue(0);
  useEffect(() => {
    beat.set(withRepeat(withSequence(withTiming(1.6, { duration: 500 }), withTiming(1, { duration: 700 })), -1, false));
  }, [beat]);
  const stop = () => {
    haptics.action();
    onStop();
  };
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    onUpdate: (event) => {
      'worklet';
      x.set(Math.max(-40, event.translationX));
    },
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && (event.translationX > width * AWAY || event.velocityX > 900)) {
        x.set(withTiming(width, { duration: 220 }, (finished) => {
          if (finished) scheduleOnRN(stop);
        }));
      } else x.set(spring(0, 'souple'));
    },
  });
  const dot = useAnimatedStyle(() => ({ opacity: 2 - beat.get(), transform: [{ scale: beat.get() }] }));
  const slide = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, x.get()) / width), transform: [{ translateX: x.get() }] }));
  const label = open ? t('carte.enDirectOuvert') : t('carte.enDirectReste', { reste: remainingLabel(until - now) });
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View style={[styles.pill, slide]} accessibilityRole="button" accessibilityHint={t('carte.enDirectArreter')} accessibilityLabel={label}>
        <View style={styles.dotWrap}>
          <Reanimated.View style={[styles.dotHalo, dot]} />
          <View style={styles.dot} />
        </View>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.hint}>{t('carte.glisserArreter')}</Text>
      </Reanimated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: fixed.liveGreenSoft },
  dotWrap: { width: 10, height: 10, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: fixed.liveGreen },
  dotHalo: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: fixed.liveGreen },
  label: { fontSize: 14, fontWeight: '700', color: fixed.white },
  hint: { fontSize: 12, color: fixed.mutedLight },
});
