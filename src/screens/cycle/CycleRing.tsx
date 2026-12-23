import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming, Easing, ReduceMotion } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Line } from 'react-native-svg';

import { CycleData } from '../../couple/cycle';
import { DAY_MS, dayInfo, dayStart, Phase } from '../../couple/cycleMath';
import { haptics } from '../../haptics';
import { dateLocale, t } from '../../i18n';
import { spring } from '../../motion';
import { fixed, textSheet } from '../../theme';

const BEAD = 24;
const TICK = 9;
const BACK_MS = 600;
// Écarter deux doigts au-delà de 1,3 : le calendrier prend le relais.
const PINCH_OPEN = 1.3;

const phaseColor = (phase: Phase | null | undefined) => (phase === 'regles' ? fixed.cycle.period : phase === 'fertile' || phase === 'ovulation' ? fixed.cycle.ovulation : fixed.ringTrack);

// Planche 09 : le cycle en anneau de crans, un par jour (rose : règles, lilas : fenêtre fertile). La bille
// est sur aujourd'hui ; le doigt la fait tourner (l'angle donne le jour, aimanté au cran), le centre montre
// ce jour-là et sa phase ; un tic par cran, un clic en changeant de phase. Lâchée, elle revient à
// aujourd'hui en 600 ms sans vibrer. Écarter deux doigts ouvre le calendrier.
export function CycleRing({
  size,
  data,
  cycleLength,
  periodLength,
  todayDay,
  now,
  todayLine,
  onCalendar,
}: {
  size: number;
  data: CycleData;
  cycleLength: number;
  periodLength: number;
  // Le jour du cycle aujourd'hui (null : rien de noté, l'anneau reste gris et immobile).
  todayDay: number | null;
  now: number;
  todayLine: string;
  onCalendar: () => void;
}) {
  const r = size / 2 - BEAD / 2 - 4;
  const today = dayStart(now);
  const step = (2 * Math.PI) / cycleLength;
  const angleOf = (cycleDay: number) => (cycleDay - 1) * step;
  const dayAt = (cycleDay: number) => dayStart(today + (cycleDay - (todayDay ?? 1)) * DAY_MS + DAY_MS / 2);
  const phases = Array.from({ length: cycleLength }, (_, i) => (todayDay === null ? null : (dayInfo(dayAt(i + 1), data.periods, cycleLength, periodLength, now)?.phase ?? null)));

  const bead = useSharedValue(angleOf(todayDay ?? 1));
  const lift = useSharedValue(1);
  const pinch = useSharedValue(1);
  useEffect(() => {
    bead.set(angleOf(todayDay ?? 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayDay, cycleLength]);

  const [shown, setShown] = useState<number | null>(null);
  const last = useRef<{ day: number; phase: Phase | null } | null>(null);
  const scrubTo = (x: number, y: number) => {
    if (todayDay === null) return;
    const angle = (Math.atan2(y - size / 2, x - size / 2) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
    const cycleDay = (Math.round(angle / step) % cycleLength) + 1;
    bead.set(angleOf(cycleDay));
    const phase = phases[cycleDay - 1];
    const previous = last.current;
    if (!previous || previous.day !== cycleDay) {
      if (previous && previous.phase !== phase) haptics.action();
      else haptics.tick();
    }
    last.current = { day: cycleDay, phase };
    setShown(cycleDay);
  };
  const release = () => {
    last.current = null;
    setShown(null);
    lift.set(spring(1, 'doux'));
    // Retour à aujourd'hui par le plus court chemin, en repassant les crans, sans vibrer.
    const from = bead.get();
    let to = angleOf(todayDay ?? 1);
    if (to - from > Math.PI) to -= 2 * Math.PI;
    if (from - to > Math.PI) to += 2 * Math.PI;
    bead.set(withTiming(to, { duration: BACK_MS, easing: Easing.bezier(0.2, 0.8, 0.2, 1), reduceMotion: ReduceMotion.System }));
  };
  const pan = usePanGesture({
    enabled: todayDay !== null,
    minDistance: 0,
    maxPointers: 1,
    runOnJS: true,
    onActivate: (event) => {
      lift.set(spring(1.25, 'vif'));
      scrubTo(event.x, event.y);
    },
    onUpdate: (event) => scrubTo(event.x, event.y),
    onFinalize: release,
  });
  const pinchGesture = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      pinch.set(Math.max(0.9, Math.min(1.4, event.scale)));
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.scale > PINCH_OPEN) scheduleOnRN(onCalendar);
    },
    onFinalize: () => {
      'worklet';
      pinch.set(spring(1, 'doux'));
    },
  });
  const gestures = useSimultaneousGestures(pan, pinchGesture);

  const beadStyle = useAnimatedStyle(() => {
    const a = bead.get();
    return { left: size / 2 + Math.sin(a) * r - BEAD / 2, top: size / 2 - Math.cos(a) * r - BEAD / 2, transform: [{ scale: lift.get() }] };
  });
  const ringStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.max(0, pinch.get() - 1) * 1.5, transform: [{ scale: pinch.get() }] }));

  const centerDay = shown ?? todayDay;
  const shownPhase = shown ? phases[shown - 1] : null;
  const date = shown ? new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: 'numeric' }).format(dayAt(shown)) : null;
  return (
    <GestureDetector gesture={gestures}>
      <Reanimated.View collapsable={false} style={[{ width: size, height: size }, ringStyle]}>
        <Svg width={size} height={size}>
          {phases.map((phase, i) => {
            const a = angleOf(i + 1);
            const isToday = todayDay === i + 1;
            const inner = r - TICK - (isToday ? 3 : 0);
            const outer = r + TICK + (isToday ? 3 : 0);
            return (
              <Line
                key={i}
                x1={size / 2 + Math.sin(a) * inner}
                y1={size / 2 - Math.cos(a) * inner}
                x2={size / 2 + Math.sin(a) * outer}
                y2={size / 2 - Math.cos(a) * outer}
                stroke={isToday ? fixed.white : phaseColor(phase)}
                strokeWidth={isToday ? 4 : 3.2}
                strokeLinecap="round"
              />
            );
          })}
        </Svg>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={[styles.day, shownPhase && { color: phaseColor(shownPhase) === fixed.ringTrack ? fixed.white : phaseColor(shownPhase) }]}>{centerDay ? `J${centerDay}` : '–'}</Text>
          <Text style={styles.line} numberOfLines={2}>
            {shown ? `${date} · ${shownPhase ? t(`cycle.phase_${shownPhase}`) : ''}` : todayLine}
          </Text>
        </View>
        {todayDay !== null && <Reanimated.View pointerEvents="none" style={[styles.bead, beadStyle]} />}
      </Reanimated.View>
    </GestureDetector>
  );
}

const styles = textSheet({
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 48 },
  day: { fontSize: 46, fontWeight: '800', color: fixed.white, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  line: { marginTop: 2, fontSize: 14, color: fixed.mutedLight, textAlign: 'center' },
  bead: { position: 'absolute', width: BEAD, height: BEAD, borderRadius: BEAD / 2, backgroundColor: fixed.white, borderWidth: 4, borderColor: fixed.lilac, boxShadow: `0px 4px 12px ${fixed.scrim}` },
});
