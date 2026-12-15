import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Plus } from 'lucide-react-native';

import { haptics } from '../../haptics';
import { dateLocale, t } from '../../i18n';
import { spring } from '../../motion';
import { fixed } from '../../theme';

const DAY_MS = 24 * 3600 * 1000;
const BAND = 60;

type ViewRef = ComponentRef<typeof View> | null;

// La case du jour sous le doigt, d'après la place de la rangée dans la fenêtre (7 cases égales).
export function dayUnder(x: number, y: number, strip: { x: number; y: number; width: number; height: number }): number | null {
  if (strip.width <= 0 || y < strip.y - BAND || y > strip.y + strip.height + BAND) return null;
  const index = Math.floor(((x - strip.x) / strip.width) * 7);
  return index >= 0 && index < 7 ? index : null;
}

function Day({ at, lit, next, hovered }: { at: number; lit: boolean; next: boolean; hovered: boolean }) {
  const grow = useSharedValue(1);
  useEffect(() => {
    grow.set(spring(hovered ? 1.12 : 1, 'vif'));
  }, [hovered, grow]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }] }));
  const date = new Date(at);
  const weekday = new Intl.DateTimeFormat(dateLocale(), { weekday: 'narrow' }).format(date);
  return (
    <Reanimated.View style={[styles.day, lit && styles.dayLit, next && styles.dayNext, hovered && styles.dayHover, style]}>
      <Text style={[styles.weekday, (lit || hovered) && styles.textOnLit]}>{weekday}</Text>
      <Text style={[styles.number, (lit || hovered) && styles.textOnLit]}>{date.getDate()}</Text>
    </Reanimated.View>
  );
}

// Planche 12 : la semaine qui vient, et la pastille « Date » qu'on fait glisser sur un jour. Le jour
// survolé grossit (tic) ; lâcher dessus ouvre la feuille de la date, déjà réglée sur ce jour. Un simple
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

  return (
    <View style={styles.wrap}>
      <View ref={strip} collapsable={false} style={styles.strip}>
        {days.map((at, index) => (
          <Day key={at} at={at} lit={litDays.has(at)} next={nextDay === at} hovered={hovered === index} />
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
  strip: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 42, height: 58, borderRadius: 16, backgroundColor: fixed.card, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayLit: { backgroundColor: fixed.lilac },
  dayNext: { borderWidth: 1.5, borderColor: fixed.heart },
  dayHover: { backgroundColor: fixed.lilac },
  weekday: { fontSize: 11, color: fixed.mutedLight, textTransform: 'uppercase' },
  number: { fontSize: 16, fontWeight: '700', color: fixed.white },
  textOnLit: { color: fixed.black },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pillWrap: { zIndex: 2 },
  pill: { height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: fixed.onSignatureSoft, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillLabel: { fontSize: 14, fontWeight: '700', color: fixed.black },
  hint: { flex: 1, fontSize: 12, color: fixed.mutedLight },
});
