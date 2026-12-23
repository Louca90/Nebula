import { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useFrameCallback, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Phase } from '../../couple/cycleMath';
import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { comet } from '../../light/arcs';
import { LIGHT_EASE, useInFront } from '../../light/page';
import { RollNumber, SwapText } from '../../light/parts';
import { fixed, motion, textSheet } from '../../theme';
import { toneLight } from '../../tones';

// Le cycle en anneau (planche « Une seule lumière ») : un point par jour, roses pour les règles, lilas pour la
// période fertile. Un reflet part du jour choisi et parcourt les jours jusqu'aux prochaines règles ; les points
// s'allument sur son passage. Le doigt sur l'anneau choisit un jour ; écarter deux doigts ouvre le calendrier.
const L = fixed.light;
export const RING_BOX = 268;
export const RING_RADIUS = 112;
const MARK = 26;
const PINCH_OPEN = 1.3;
const PAUSE = 1.6;

const isPeriod = (phase: Phase | null) => phase === 'regles';
const isFertile = (phase: Phase | null) => phase === 'fertile' || phase === 'ovulation';
export const dayAngle = (day: number, days: number) => -90 + ((day - 1) / days) * 360;

// Le voyage du reflet : ce qu'il reste à parcourir (en largeurs d'écran) et le temps qu'il y met.
function trip(day: number, days: number, radius: number) {
  const length = ((days + 1 - day) / days) * 2 * Math.PI * radius;
  return { length, seconds: 2.4 + length * 2.2 };
}
export const cycleComet = (day: number, days: number, radius: number) => {
  const { length, seconds } = trip(day, days, radius);
  return comet(seconds, 0.075, 1, length, PAUSE);
};

function Dot({ index, days, phase, k, head }: { index: number; days: number; phase: Phase | null; k: number; head: SharedValue<number> }) {
  const angle = (dayAngle(index + 1, days) * Math.PI) / 180;
  const marked = isPeriod(phase) || isFertile(phase);
  const size = (isPeriod(phase) ? 12 : isFertile(phase) ? 9 : 6) * k;
  const lit = useAnimatedStyle(() => {
    const at = head.get();
    const away = at ? Math.abs(index + 1 - (at > days + 0.5 ? 1 : at)) : 9;
    return away < 1.6 ? { opacity: 1, transform: [{ scale: 1 + 0.5 * (1 - away / 1.6) }] } : { opacity: marked ? 0.82 : 0.6, transform: [{ scale: 1 }] };
  });
  return (
    <Reanimated.View
      pointerEvents="none"
      style={[
        styles.dot,
        {
          left: (RING_BOX / 2 + RING_RADIUS * Math.cos(angle)) * k - size / 2,
          top: (RING_BOX / 2 + RING_RADIUS * Math.sin(angle)) * k - size / 2,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: isPeriod(phase) ? toneLight('rose') : isFertile(phase) ? L.lilac : L.dayDot,
        },
        lit,
      ]}
    />
  );
}

export function CycleRing({
  k,
  radius,
  phases,
  day,
  above,
  number,
  below,
  onDay,
  onCenter,
  onCalendar,
}: {
  k: number;
  // Le rayon de l'anneau en largeurs d'écran (celui de la lumière).
  radius: number;
  // La phase de chaque jour du cycle affiché.
  phases: (Phase | null)[];
  // Le jour choisi (null : rien de noté, l'anneau reste gris et immobile).
  day: number | null;
  above: string;
  number: number | null;
  below: string;
  onDay: (day: number) => void;
  onCenter: () => void;
  onCalendar: () => void;
}) {
  const days = phases.length;
  const size = RING_BOX * k;
  const inFront = useInFront();

  // Le reflet de la lumière, suivi au jour près pour allumer les points : même départ, même durée.
  const head = useSharedValue(0);
  const from = useSharedValue(-1);
  const travel = useMemo(() => (day === null ? null : { day, ...trip(day, days, radius) }), [day, days, radius]);
  const frame = useFrameCallback(({ timestamp }) => {
    if (!travel) return;
    if (from.get() < 0) from.set(timestamp);
    const v = (((timestamp - from.get()) / 1000) % (travel.seconds + PAUSE)) / travel.seconds;
    head.set(v < 1 ? travel.day + (days + 1 - travel.day) * v : 0);
  }, false);
  const alive = inFront && travel !== null && !motion.reduced;
  useEffect(() => {
    from.set(-1);
    head.set(0);
    frame.setActive(alive);
    return () => frame.setActive(false);
  }, [alive, travel, frame, from, head]);

  // La bille glisse d'un jour à l'autre par le plus court chemin.
  const goal = day === null ? -90 : dayAngle(day, days);
  const angle = useSharedValue(goal);
  const last = useRef(goal);
  useEffect(() => {
    let next = goal;
    while (next - last.current > 180) next -= 360;
    while (next - last.current < -180) next += 360;
    last.current = next;
    angle.set(withTiming(next, { duration: motion.reduced ? 0 : 160, easing: LIGHT_EASE }));
  }, [goal, angle]);
  const mark = useAnimatedStyle(() => {
    const a = (angle.get() * Math.PI) / 180;
    return { transform: [{ translateX: RING_RADIUS * k * Math.cos(a) }, { translateY: RING_RADIUS * k * Math.sin(a) }] };
  });

  const touched = useRef<number | null>(null);
  const scrub = (x: number, y: number) => {
    const turn = (Math.atan2(y - size / 2, x - size / 2) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
    const next = (Math.round((turn / (2 * Math.PI)) * days) % days) + 1;
    const before = touched.current;
    if (next === before) return;
    if (before !== null && phases[before - 1] !== phases[next - 1]) haptics.action();
    else haptics.tick();
    touched.current = next;
    onDay(next);
  };
  const pinch = useSharedValue(1);
  const pinchGesture = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      pinch.set(Math.max(0.94, Math.min(1.4, event.scale)));
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.scale > PINCH_OPEN) scheduleOnRN(onCalendar);
    },
    onFinalize: () => {
      'worklet';
      pinch.set(withTiming(1, { duration: 320, easing: LIGHT_EASE }));
    },
  });
  const pan = usePanGesture({
    enabled: day !== null,
    minDistance: 0,
    maxPointers: 1,
    runOnJS: true,
    simultaneousWith: pinchGesture,
    onActivate: (event) => {
      touched.current = day;
      scrub(event.x, event.y);
    },
    onUpdate: (event) => scrub(event.x, event.y),
  });
  const opened = useAnimatedStyle(() => ({ opacity: 1 - Math.max(0, pinch.get() - 1) * 1.5, transform: [{ scale: pinch.get() }] }));

  const inner = (RING_RADIUS - 30) * 2 * k;
  const label = `${above} ${number ?? ''} ${below}`;
  return (
    <GestureDetector gesture={pinchGesture}>
      <Reanimated.View collapsable={false} style={[{ width: size, height: size }, opened]}>
        <GestureDetector gesture={pan}>
          <View
            collapsable={false}
            style={StyleSheet.absoluteFill}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t('lumiere.jourDuCycle')}
            accessibilityValue={day === null ? undefined : { min: 1, max: days, now: day, text: label }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={({ nativeEvent }) => {
              if (day !== null) onDay(nativeEvent.actionName === 'increment' ? (day % days) + 1 : ((day - 2 + days) % days) + 1);
            }}
          >
            {phases.map((phase, index) => (
              <Dot key={index} index={index} days={days} phase={phase} k={k} head={head} />
            ))}
            {day !== null && <Reanimated.View pointerEvents="none" style={[styles.mark, { left: size / 2 - (MARK * k) / 2, top: size / 2 - (MARK * k) / 2, width: MARK * k, height: MARK * k, borderRadius: (MARK * k) / 2 }, mark]} />}
          </View>
        </GestureDetector>
        {/* Le milieu n'est pas l'anneau : on peut y faire défiler la page, et un appui revient à aujourd'hui. */}
        <Pressable onPress={onCenter} accessibilityRole="button" accessibilityLabel={label} style={[styles.center, { left: (size - inner) / 2, top: (size - inner) / 2, width: inner, height: inner }]}>
          <SwapText text={above} style={styles.line} numberOfLines={2} />
          {number !== null && (
            <View style={{ marginTop: 12 * k, marginBottom: 14 * k }}>
              <RollNumber value={number} size={104 * k} />
            </View>
          )}
          {!!below && <SwapText text={below} style={styles.line} numberOfLines={1} />}
        </Pressable>
      </Reanimated.View>
    </GestureDetector>
  );
}

const styles = textSheet({
  dot: { position: 'absolute' },
  mark: { position: 'absolute', backgroundColor: L.ink },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  line: { fontSize: 15, lineHeight: 20, color: L.soft, textAlign: 'center' },
});
