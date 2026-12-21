import { useRef } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { ChevronUp, Phone, Video } from 'lucide-react-native';

import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { spring } from '../../motion';
import { LiquidFill } from '../../components/liquid';
import { fixed } from '../../theme';
import { toneSolid } from '../../tones';

// Planche 05 : décrocher comme on tire une ficelle. La pilule suit le doigt vers le haut et s'étire
// (hauteur = traction) ; au-delà de 120 points elle résiste, et la lâcher là décroche.
const PULL = 120;
const BASE = 64;
const FLING_VY = -1.2;

export function AnswerPull({ video, onAnswer }: { video: boolean; onAnswer: () => void }) {
  const pull = useSharedValue(0);
  const latest = useRef({ onAnswer, armed: false });
  latest.current.onAnswer = onAnswer;

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        latest.current.armed = false;
      },
      onPanResponderMove: (_event, gesture) => {
        const up = Math.max(0, -gesture.dy);
        const value = up <= PULL ? up : PULL + (up - PULL) * 0.35;
        pull.set(value);
        const armed = up >= PULL;
        if (armed !== latest.current.armed) {
          latest.current.armed = armed;
          haptics.tick();
        }
      },
      onPanResponderRelease: (_event, gesture) => {
        if (-gesture.dy >= PULL || (gesture.vy < FLING_VY && -gesture.dy > PULL / 3)) {
          haptics.action();
          pull.set(spring(PULL * 1.4, 'vif'));
          latest.current.onAnswer();
        } else pull.set(spring(0, 'souple'));
      },
      onPanResponderTerminate: () => pull.set(spring(0, 'souple')),
    }),
  ).current;

  const pill = useAnimatedStyle(() => ({ height: BASE + pull.get(), transform: [{ translateY: -pull.get() / 2 }] }));
  const hint = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, pull.get() / 40) }));
  const Icon = video ? Video : Phone;
  return (
    <View style={styles.wrap}>
      <Reanimated.View style={[styles.hint, hint]}>
        <ChevronUp size={18} color={fixed.mutedLight} strokeWidth={2} />
        <Text style={styles.hintLabel}>{t('appel.tirerDecrocher')}</Text>
      </Reanimated.View>
      <View style={styles.track}>
        <Reanimated.View {...responder.panHandlers} accessible={false} style={[styles.pill, pill]}>
          {/* Le dégradé a la taille de la pilule la plus longue : la tirer le découvre, sans l'étirer. */}
          <View pointerEvents="none" style={styles.liquid}>
            <LiquidFill look="liquide" tone="vert" unit={BASE} />
          </View>
          <Icon size={26} color={fixed.white} strokeWidth={2} />
        </Reanimated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 10, marginBottom: 24 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hintLabel: { fontSize: 13, color: fixed.mutedLight },
  track: { height: BASE, justifyContent: 'flex-end', alignItems: 'center' },
  liquid: { position: 'absolute', left: 0, bottom: 0, width: BASE, height: BASE + PULL * 2 },
  pill: { position: 'absolute', bottom: 0, width: BASE, borderRadius: BASE / 2, backgroundColor: toneSolid('vert'), overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-start', paddingTop: 19 },
});
