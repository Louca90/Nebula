import { Image, StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Music } from 'lucide-react-native';

import { haptics } from '../../haptics';
import { spring } from '../../motion';
import { fixed } from '../../theme';
import { VinylCover } from './Vinyl';

// Les pochettes de dessous dépassent à gauche (à droite, c'est le vinyle qui sort), plus petites et penchées.
const BEHIND = [
  { dx: -10, scale: 0.9, rotate: -5, opacity: 0.75 },
  { dx: -18, scale: 0.8, rotate: -10, opacity: 0.45 },
];
const INSET = 18;
const PEEK = 16;
const FLING_V = 700;

function Cover({ art, size }: { art?: string | null; size: number }) {
  return art ? (
    <Image source={{ uri: art }} style={[styles.cover, { width: size, height: size }]} />
  ) : (
    <View style={[styles.cover, styles.empty, { width: size, height: size }]}>
      <Music size={22} color={fixed.lilac} strokeWidth={1.8} />
    </View>
  );
}

// Planche 11 : ses derniers morceaux en pile. Un revers jette la pochette du dessus : elle s'envole,
// la suivante monte (et la jetée repasse sous la pile). Le vinyle ne sort que du morceau en cours.
export function CoverPile({ arts, index, size, live, onNext }: { arts: (string | null)[]; index: number; size: number; live: boolean; onNext: () => void }) {
  const x = useSharedValue(0);
  const count = arts.length;
  const next = () => {
    haptics.tick();
    onNext();
  };
  const pan = usePanGesture({
    enabled: count > 1,
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    onUpdate: (event) => {
      'worklet';
      x.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      const away = Math.abs(event.translationX) > size * 0.5 || Math.abs(event.velocityX) > FLING_V;
      if (!event.canceled && away) {
        const dir = event.translationX + event.velocityX * 0.05 < 0 ? -1 : 1;
        x.set(
          withTiming(dir * size * 2.4, { duration: 180 }, (finished) => {
            if (!finished) return;
            scheduleOnRN(next);
            x.set(0);
          }),
        );
      } else x.set(spring(0, 'rebond'));
    },
  });
  const top = useAnimatedStyle(() => {
    const tx = x.get();
    return { opacity: 1 - Math.min(0.8, Math.abs(tx) / (size * 3)), transform: [{ translateX: tx }, { rotate: `${tx / 12}deg` }] };
  });
  // Pendant le jet, les pochettes de dessous avancent déjà d'un cran.
  const lift = (step: number) => {
    'worklet';
    return Math.min(1, Math.abs(x.get()) / (size * 1.2)) * step;
  };
  const behind0 = useAnimatedStyle(() => {
    const k = lift(1);
    const a = BEHIND[0];
    return { opacity: a.opacity + (1 - a.opacity) * k, transform: [{ translateX: a.dx * (1 - k) }, { scale: a.scale + (1 - a.scale) * k }, { rotate: `${a.rotate * (1 - k)}deg` }] };
  });
  const behind1 = useAnimatedStyle(() => {
    const k = lift(1);
    const a = BEHIND[1];
    const b = BEHIND[0];
    return {
      opacity: a.opacity + (b.opacity - a.opacity) * k,
      transform: [{ translateX: a.dx + (b.dx - a.dx) * k }, { scale: a.scale + (b.scale - a.scale) * k }, { rotate: `${a.rotate + (b.rotate - a.rotate) * k}deg` }],
    };
  });
  const at = (offset: number) => arts[(index + offset) % count];
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View style={{ width: size + INSET + PEEK, height: size }}>
        {count > 2 && (
          <Reanimated.View style={[styles.layer, behind1]}>
            <Cover art={at(2)} size={size} />
          </Reanimated.View>
        )}
        {count > 1 && (
          <Reanimated.View style={[styles.layer, behind0]}>
            <Cover art={at(1)} size={size} />
          </Reanimated.View>
        )}
        <Reanimated.View style={[styles.layer, top]}>{index === 0 ? <VinylCover art={at(0)} size={size} live={live} /> : <Cover art={at(0)} size={size} />}</Reanimated.View>
      </Reanimated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: INSET },
  cover: { borderRadius: 10 },
  empty: { backgroundColor: fixed.cardSolid, alignItems: 'center', justifyContent: 'center' },
});
