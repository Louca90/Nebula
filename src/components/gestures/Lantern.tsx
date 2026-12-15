import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '../../haptics';
import { fixed } from '../../theme';

const SIZE = 34;
const RISE_MS = 1200;
const BURST_MS = 520;
const SPARKS = 8;
const RISE = { duration: RISE_MS, easing: Easing.bezier(0.2, 0.8, 0.2, 1), reduceMotion: ReduceMotion.System };

function Spark({ index, burst }: { index: number; burst: SharedValue<number> }) {
  const angle = (index / SPARKS) * Math.PI * 2;
  const style = useAnimatedStyle(() => {
    const p = burst.get();
    return {
      opacity: p === 0 ? 0 : 1 - p,
      transform: [{ translateX: Math.cos(angle) * 56 * p }, { translateY: Math.sin(angle) * 56 * p }, { scale: 1 - 0.5 * p }],
    };
  });
  return <Reanimated.View style={[styles.spark, style]} />;
}

// Planches 04 et 21 : une lanterne, une lueur dorée qui flotte.
// - arrive : sa pensée monte du bas de l'écran jusqu'au centre, flotte, puis éclate en étincelles ;
// - part : la mienne quitte le centre et monte hors de l'écran.
// `from` est la distance (en points) entre le centre de la scène et le bas de l'écran.
export function Lantern({ mode, from, delay = 0, onDone }: { mode: 'arrive' | 'part'; from: number; delay?: number; onDone?: () => void }) {
  const y = useSharedValue(mode === 'arrive' ? from : 0);
  const glow = useSharedValue(0);
  const burst = useSharedValue(0);

  useEffect(() => {
    const done = () => onDone?.();
    const thud = () => haptics.thud();
    glow.set(withDelay(delay, withTiming(1, { duration: 240 })));
    if (mode === 'arrive') {
      y.set(withDelay(delay, withSequence(withTiming(0, RISE), withTiming(-7, { duration: 600 }), withTiming(0, { duration: 600 }))));
      burst.set(
        withDelay(
          delay + RISE_MS + 1200,
          withTiming(1, { duration: BURST_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
            if (finished) scheduleOnRN(done);
          }),
        ),
      );
      const timer = setTimeout(thud, delay + RISE_MS + 1200);
      return () => clearTimeout(timer);
    }
    y.set(
      withDelay(
        delay,
        withTiming(-from * 1.6, { ...RISE, easing: Easing.in(Easing.quad) }, (finished) => {
          if (finished) scheduleOnRN(done);
        }),
      ),
    );
    // Le composant ne rejoue qu'à son montage : chaque lanterne est une nouvelle instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const body = useAnimatedStyle(() => ({
    opacity: glow.get() * (burst.get() > 0 ? 1 - burst.get() : 1),
    transform: [{ translateY: y.get() }, { scale: 1 + 0.4 * burst.get() }],
  }));
  const sparks = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <View pointerEvents="none" style={styles.layer}>
      <Reanimated.View style={[styles.lantern, body]}>
        <View style={styles.core} />
      </Reanimated.View>
      {mode === 'arrive' && (
        <Reanimated.View style={[styles.sparks, sparks]}>
          {Array.from({ length: SPARKS }, (_, index) => (
            <Spark key={index} index={index} burst={burst} />
          ))}
        </Reanimated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lantern: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: fixed.lanternGlow,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `0px 0px 28px 10px ${fixed.lanternGlow}`,
  },
  core: {
    width: SIZE * 0.5,
    height: SIZE * 0.5,
    borderRadius: SIZE,
    backgroundColor: fixed.lanternCore,
  },
  sparks: {
    position: 'absolute',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spark: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: fixed.lanternCore,
  },
});
