import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Plus } from 'lucide-react-native';

import { haptics } from '../../haptics';
import { dateLocale, t } from '../../i18n';
import { morph, spring } from '../../motion';
import { LiquidFill } from '../../components/liquid';
import { fixed } from '../../theme';

const DAY_MS = 24 * 3600 * 1000;
const BAND = 60;
const DAY_WIDTH = 42;
const DAY_HEIGHT = 58;

type ViewRef = ComponentRef<typeof View> | null;

// La case du jour sous le doigt, d'après la place de la rangée dans la fenêtre (7 cases égales).
export function dayUnder(x: number, y: number, strip: { x: number; y: number; width: number; height: number }): number | null {
  if (strip.width <= 0 || y < strip.y - BAND || y > strip.y + strip.height + BAND) return null;
  const index = Math.floor(((x - strip.x) / strip.width) * 7);
  return index >= 0 && index < 7 ? index : null;
}

function Day({ at, lit, under }: { at: number; lit: boolean; under: boolean }) {
  const date = new Date(at);
  const weekday = new Intl.DateTimeFormat(dateLocale(), { weekday: 'narrow' }).format(date);
  return (
    <View style={[styles.day, !under && lit && styles.dayLit]}>
      <Text style={[styles.weekday, under && styles.weekdayOn]}>{weekday}</Text>
      <Text style={styles.number}>{date.getDate()}</Text>
    </View>
  );
}

// Planche 12 : la semaine qui vient, et la pastille « Date » qu'on fait glisser sur un jour. Un seul dégradé
// fait toute la semaine et ne bouge pas ; la case du jour n'en est que la découpe : posée sur la prochaine
// date, elle glisse en ligne droite sous le jour survolé (tic) ; lâcher dessus ouvre la feuille de la date, déjà réglée sur ce jour. Un simple
// appui sur la pastille ouvre la feuille comme avant.
export function WeekDrop({ today, litDays, nextDay, onDrop, onAdd }: { today: number; litDays: Set<number>; nextDay: number | null; onDrop: (day: number) => void; onAdd: () => void }) {
  const strip = useRef<ViewRef>(null);
  const box = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const [hovered, setHovered] = useState<number | null>(null);
  const hoveredRef = useRef<number | null>(null);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(1);
  const days = Array.from({ length: 7 }, (_, index) => today + index * DAY_MS);

  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 6,
    onActivate: () => {
      haptics.action();
      lifted.set(spring(1.1, 'vif'));
      strip.current?.measureInWindow((x, y, width, height) => {
        box.current = { x, y, width, height };
      });
    },
    onUpdate: (event) => {
      dx.set(event.translationX);
      dy.set(event.translationY);
      const index = dayUnder(event.absoluteX, event.absoluteY, box.current);
      if (index === hoveredRef.current) return;
      hoveredRef.current = index;
      setHovered(index);
      if (index !== null) haptics.tick();
    },
    onDeactivate: (event) => {
      const index = hoveredRef.current;
      if (index !== null && !event.canceled) {
        haptics.thud();
        onDrop(days[index]);
      }
    },
    onFinalize: () => {
      hoveredRef.current = null;
      setHovered(null);
      dx.set(spring(0, 'souple'));
      dy.set(spring(0, 'souple'));
      lifted.set(spring(1, 'doux'));
    },
  });
  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dx.get() }, { translateY: dy.get() }, { scale: lifted.get() }] }));

  // La découpe : sous le doigt pendant qu'on glisse, sinon sur la prochaine date de la semaine.
  const [width, setWidth] = useState(0);
  const nextIndex = nextDay === null ? -1 : days.indexOf(nextDay);
  const index = hovered ?? nextIndex;
  const place = useSharedValue(Math.max(0, index));
  const seen = useSharedValue(index >= 0 ? 1 : 0);
  useEffect(() => {
    if (index >= 0) {
      if (seen.get() < 0.05) place.set(index);
      else place.set(morph(index));
    }
    seen.set(morph(index >= 0 ? 1 : 0));
  }, [index, place, seen]);
  const slot = (width - DAY_WIDTH) / 6;
  const clip = useAnimatedStyle(() => ({ opacity: seen.get(), transform: [{ translateX: place.get() * slot }] }));
  const counter = useAnimatedStyle(() => ({ transform: [{ translateX: -place.get() * slot }] }));

  return (
    <View style={styles.wrap}>
      <View ref={strip} collapsable={false} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.strip}>
        {width > 0 && (
          <Reanimated.View pointerEvents="none" style={[styles.clip, clip]}>
            <Reanimated.View style={[styles.fill, { width }, counter]}>
              <LiquidFill look="marbre" unit={58} />
            </Reanimated.View>
          </Reanimated.View>
        )}
        {days.map((at, day) => (
          <Day key={at} at={at} lit={litDays.has(at)} under={day === index} />
        ))}
      </View>
      <View style={styles.footer}>
        <GestureDetector gesture={drag}>
          <Reanimated.View style={[styles.pillWrap, pillStyle]}>
            <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={t('dates.ajouter')} style={styles.pill}>
              <Plus size={16} color={fixed.black} strokeWidth={2.2} />
              <Text style={styles.pillLabel}>{t('dates.pastille')}</Text>
            </Pressable>
          </Reanimated.View>
        </GestureDetector>
        <Text style={styles.hint}>{t('dates.glisserJour')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 12, gap: 14 },
  strip: { flexDirection: 'row', justifyContent: 'space-between', borderRadius: 16, backgroundColor: fixed.card },
  clip: { position: 'absolute', left: 0, top: 0, width: DAY_WIDTH, height: DAY_HEIGHT, borderRadius: 16, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, height: DAY_HEIGHT },
  day: { width: DAY_WIDTH, height: DAY_HEIGHT, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayLit: { backgroundColor: fixed.onLiquidSoft },
  weekday: { fontSize: 11, color: fixed.mutedLight, textTransform: 'uppercase' },
  number: { fontSize: 16, fontWeight: '700', color: fixed.white },
  weekdayOn: { color: fixed.windowText },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pillWrap: { zIndex: 2 },
  pill: { height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: fixed.onSignatureSoft, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillLabel: { fontSize: 14, fontWeight: '700', color: fixed.black },
  hint: { flex: 1, fontSize: 12, color: fixed.mutedLight },
});
