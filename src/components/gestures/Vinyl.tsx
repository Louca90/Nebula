import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { Music } from 'lucide-react-native';

import { spring } from '../../motion';
import { fixed } from '../../theme';

// 20 tours par minute : un tour toutes les 3 s.
const TURN_MS = 3000;
const PEEK = 16;

// Planche 11 : la pochette, et derrière elle le vinyle qui sort un peu et tourne tant qu'elle écoute.
// peek : de combien le disque sort à droite ; delay : il ne sort qu'après l'arrivée de la pochette.
export function VinylCover({ art, size, live, peek = PEEK, radius = 10, delay = 0 }: { art?: string | null; size: number; live: boolean; peek?: number; radius?: number; delay?: number }) {
  const still = useReducedMotion();
  const out = useSharedValue(0);
  const turn = useSharedValue(0);

  useEffect(() => {
    out.set(withDelay(delay, spring(live ? 1 : 0.35, 'doux')));
    if (live && !still) {
      turn.set(0);
      turn.set(
        withRepeat(
          withTiming(360, {
            duration: TURN_MS,
            easing: Easing.linear,
            reduceMotion: ReduceMotion.Never,
          }),
          -1,
          false,
        ),
      );
    } else cancelAnimation(turn);
    return () => cancelAnimation(turn);
  }, [live, still, out, turn, delay]);

  const disc = size - 6;
  const discStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: peek * out.get() }, { rotate: `${turn.get()}deg` }],
  }));
  const label = Math.round(disc * 0.36);

  return (
    <View style={{ width: size + peek, height: size }}>
      <Reanimated.View
        style={[
          styles.disc,
          {
            width: disc,
            height: disc,
            borderRadius: disc / 2,
            top: 3,
            left: 3,
          },
          discStyle,
        ]}
      >
        <View style={[styles.groove, { width: disc * 0.78, height: disc * 0.78, borderRadius: disc }]} />
        <View style={[styles.groove, { width: disc * 0.58, height: disc * 0.58, borderRadius: disc }]} />
        {art ? (
          <Image source={{ uri: art }} style={{ width: label, height: label, borderRadius: label / 2 }} />
        ) : (
          <View style={[styles.label, { width: label, height: label, borderRadius: label / 2 }]} />
        )}
      </Reanimated.View>
      {art ? (
        <Image source={{ uri: art }} style={[styles.cover, { width: size, height: size, borderRadius: radius }]} />
      ) : (
        <View style={[styles.cover, styles.coverEmpty, { width: size, height: size, borderRadius: radius }]}>
          <Music size={Math.max(24, size / 4)} color={fixed.lilac} strokeWidth={1.8} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    position: 'absolute',
    backgroundColor: fixed.vinyl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groove: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: fixed.vinylGroove,
  },
  label: {
    backgroundColor: fixed.lilac,
  },
  cover: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: 10,
  },
  coverEmpty: {
    backgroundColor: fixed.cardSolid,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
