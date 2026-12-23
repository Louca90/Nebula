import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react-native';
import { randombytes_buf, to_base64 } from 'react-native-libsodium';

import { chat } from '../chat/manager';
import { PageBackdrop } from '../components/PageBackdrop';
import { fingerRect, showPopMenu } from '../components/popMenu';
import { WakePressable } from '../components/pressLight';
import { Sheet } from '../components/Sheet';
import { Toggle } from '../components/Toggle';
import { IconButton, useInsets, useNavigationBarHeight } from '../components/ui';
import { CoupleDate, CoupleDates, daysUntil, MAX_DATES, MAX_TITLE, nextOccurrence, saveDates, useDates } from '../couple/dates';
import { haptics } from '../haptics';
import { dateLocale, t } from '../i18n';
import { breath, horizon, passing, type Light } from '../light/arcs';
import { Glide, Rise, useInFront, useLightScroll, useUnits } from '../light/page';
import { EASE_CSS, Idle, LightButton, LightHeader, RollNumber, Round } from '../light/parts';
import { Contact } from '../storage';
import { createStyles, fixed, useColors } from '../theme';
import { WeekDrop } from './dates/WeekDrop';

// Nos dates (planche « Une seule lumière ») : la date choisie en très grand, la lumière juste dessous, les heures
// qui défilent, et les autres dates de plus en plus petites. Tout change des deux côtés : chaque modification part
// chez l'autre téléphone (la plus récente gagne).
type Props = { partner: Contact | null; onBack: () => void };

const SIDE = 20;
const HOUR = 3600 * 1000;

function format(at: number, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(dateLocale(), options).format(at);
}

function startOfDay(at: number) {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

// Un petit calendrier : le mois, ses flèches, et le jour choisi en lilas.
export function MonthPicker({ value, onChange }: { value: number; onChange: (at: number) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [month, setMonth] = useState(() => {
    const date = new Date(value);
    return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  });
  const first = new Date(month);
  const offset = (first.getDay() + 6) % 7;
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [...Array.from({ length: offset }, () => null), ...Array.from({ length }, (_, index) => new Date(first.getFullYear(), first.getMonth(), index + 1).getTime())];
  const weekdays = Array.from({ length: 7 }, (_, index) => format(new Date(2024, 0, 1 + index).getTime(), { weekday: 'narrow' }));
  const shift = (step: number) => {
    haptics.select();
    setMonth(new Date(first.getFullYear(), first.getMonth() + step, 1).getTime());
  };
  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <IconButton onPress={() => shift(-1)} label={t('dates.moisPrecedent')}>
          <ChevronLeft size={20} color={colors.text} strokeWidth={1.8} />
        </IconButton>
        <Text style={styles.monthTitle}>{format(month, { month: 'long', year: 'numeric' })}</Text>
        <IconButton onPress={() => shift(1)} label={t('dates.moisSuivant')}>
          <ChevronRight size={20} color={colors.text} strokeWidth={1.8} />
        </IconButton>
      </View>
      <View style={styles.grid}>
        {weekdays.map((day, index) => (
          <Text key={`w${index}`} style={styles.weekday}>
            {day}
          </Text>
        ))}
        {cells.map((at, index) =>
          at === null ? (
            <View key={`e${index}`} style={styles.cell} />
          ) : (
            <Pressable key={at} onPress={() => onChange(at)} accessibilityRole="button" accessibilityLabel={format(at, { day: 'numeric', month: 'long', year: 'numeric' })} style={styles.cell}>
              {/* Jamais fusionnée par React Native (sinon le rond du jour choisi sortait carré). */}
              <View collapsable={false} style={[styles.day, startOfDay(value) === at && styles.daySelected]}>
                <Text style={[styles.dayText, startOfDay(value) === at && styles.dayTextSelected]}>{new Date(at).getDate()}</Text>
              </View>
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

// La feuille : soit la prochaine fois (juste le jour), soit une date à ne pas oublier (nom, jour, chaque année).
// initialAt : le jour sur lequel la pastille « Date » a été déposée (planche 12).
function DateSheet({ initial, initialAt, mode, onClose, onSave, onDelete }: { initial: CoupleDate | null; initialAt?: number; mode: 'next' | 'date'; onClose: () => void; onSave: (date: CoupleDate) => void; onDelete?: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [at, setAt] = useState(initial?.at ?? initialAt ?? startOfDay(Date.now()));
  const [title, setTitle] = useState(initial?.title ?? '');
  const [yearly, setYearly] = useState(initial?.yearly ?? true);
  const ready = mode === 'next' || title.trim().length > 0;
  return (
    <Sheet title={mode === 'next' ? t('dates.prochaineFois') : initial ? initial.title : t('dates.nouvelle')} onClose={onClose} keyboard>
      {(close) => (
        <View style={styles.sheetBody}>
          {mode === 'date' && (
            <TextInput
              value={title}
              onChangeText={(text) => setTitle(text.slice(0, MAX_TITLE))}
              placeholder={t('dates.nom')}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              autoFocus={!initial}
            />
          )}
          <MonthPicker value={at} onChange={setAt} />
          {mode === 'date' && (
            <View style={styles.yearlyRow}>
              <Text style={styles.yearlyLabel}>{t('dates.chaqueAnnee')}</Text>
              <Toggle value={yearly} onChange={setYearly} label={t('dates.chaqueAnnee')} />
            </View>
          )}
          <LightButton
            label={t('dates.enregistrer')}
            icon="check"
            color="violet"
            onSheet
            disabled={!ready}
            onPress={() => close(() => onSave({ id: initial?.id ?? to_base64(randombytes_buf(9)), title: title.trim(), at, yearly }))}
          />
          {onDelete && <LightButton label={t('dates.supprimer')} icon="trash" color="rouge" onSheet onPress={() => close(onDelete)} />}
        </View>
      )}
    </Sheet>
  );
}

// --- Une date : son nombre de jours, en très grand quand elle est choisie, plus petit en s'éloignant d'elle ---

type Line = { id: string; title: string; at: number; date: CoupleDate | null };

// Les tailles de la planche, selon la distance à la date choisie.
const SIZES = [150, 74, 56, 42];
const NUMBER_LINE = 0.82;
const TITLE = 20;
const SMALL = 15;
const GROW = { transitionDuration: '500ms', transitionTimingFunction: EASE_CSS } as const;
const growRow = { ...GROW, transitionProperty: 'height' } as const;
const growNumber = { ...GROW, transitionProperty: ['transform', 'opacity'] as ('transform' | 'opacity')[] };
const growTop = { ...GROW, transitionProperty: 'top' } as const;
const growText = { ...GROW, transitionProperty: ['left', 'top', 'opacity'] as ('left' | 'top' | 'opacity')[] };

function lineSizes(away: number, k: number) {
  const size = SIZES[Math.min(away, SIZES.length - 1)] * k;
  const number = size * NUMBER_LINE;
  // Choisie : le nombre, la lumière dessous, puis le titre. Sinon : le nombre et le titre côte à côte.
  return away === 0 ? { size, number, top: 10, height: 10 + number + 28 * k + 74 + 26 } : { size, number, top: 15, height: 30 + Math.max(number, 40) };
}

function DateLine({ line, away, index, k, now, clock, onPress, onEdit, onDelete }: { line: Line; away: number; index: number; k: number; now: number; clock: string | null; onPress: () => void; onEdit: () => void; onDelete: () => void }) {
  const styles = useStyles();
  const chosen = away === 0;
  const { size, number, top, height } = lineSizes(away, k);
  const days = daysUntil(line.at, now);
  const past = line.at < startOfDay(now);
  // Le nombre est dessiné une fois, en grand, puis réduit : sa largeur place le titre à côté.
  const [wide, setWide] = useState(SIZES[0] * k * 0.6 * String(days).length);
  const scale = size / (SIZES[0] * k);
  // Comme la planche : le jour entier pour la date choisie, « 2 février » pour les autres ; l'année si c'est loin.
  const day = format(line.at, { ...(chosen && { weekday: 'long' }), day: 'numeric', month: 'long', ...(Math.abs(days) > 300 && { year: 'numeric' }), ...(chosen && !wholeDay(line.at) && { hour: '2-digit', minute: '2-digit' }) });
  const detail = past ? t('dates.passee') : days === 0 ? t('dates.aujourdhui') : day.charAt(0).toUpperCase() + day.slice(1);
  return (
    <Rise i={index + 1}>
      <WakePressable
        onPress={onPress}
        onLongPress={(event) =>
          showPopMenu(fingerRect(event), [
            { icon: Pencil, label: t('dates.changer'), onPress: onEdit },
            { icon: Trash2, label: t('dates.supprimer'), danger: true, onPress: onDelete },
          ])
        }
        accessibilityRole="button"
        accessibilityState={{ selected: chosen }}
        accessibilityLabel={`${line.title}, ${days === 0 ? t('dates.aujourdhuiCourt') : t('dates.dansJ', { n: days })}`}
      >
        <Reanimated.View style={[{ height }, growRow]}>
          <Reanimated.View style={[styles.number, { top: top + (chosen ? 0 : (height - 30 - number) / 2) }, growTop]}>
            <Idle kind="echo" on={!chosen} delay={index * 0.55}>
              <Reanimated.View style={[styles.corner, { opacity: chosen ? 1 : 0.6, transform: [{ scale }] }, growNumber]} onLayout={(event) => setWide(event.nativeEvent.layout.width)}>
                <DayNumber glide={index === 0} days={days} size={SIZES[0] * k} />
              </Reanimated.View>
            </Idle>
          </Reanimated.View>
          <Reanimated.View
            style={[
              styles.words,
              chosen
                ? { left: 0, right: 56, top: top + number + 28 * k, opacity: 1 }
                : { left: wide * scale + 16, right: 0, top: (height - 40) / 2, opacity: 0.6 },
              growText,
            ]}
          >
            <Reanimated.View style={[styles.corner, { transform: [{ scale: chosen ? 1 : SMALL / TITLE }] }, growNumber]}>
              <Text style={[styles.lineTitle, !chosen && styles.far]} numberOfLines={1}>
                {line.title}
              </Text>
            </Reanimated.View>
            <Reanimated.View style={[{ transform: [{ translateY: chosen ? 0 : -6 }] }, growNumber]}>
              <Text style={styles.lineDetail} numberOfLines={1}>
                {detail}
              </Text>
            </Reanimated.View>
            {chosen && !!clock && (
              <Text style={styles.lineDetail} numberOfLines={1}>
                {clock}
              </Text>
            )}
          </Reanimated.View>
          {chosen && (
            <Reanimated.View entering={FadeIn.delay(260).duration(260)} style={[styles.edit, { top: top + number + 28 * k }]}>
              <Round icon="pencil" size={44} label={t('dates.changer')} onPress={onEdit} />
            </Reanimated.View>
          )}
        </Reanimated.View>
      </WakePressable>
    </Rise>
  );
}

const wholeDay = (at: number) => at === startOfDay(at);

// Le nombre de la première ligne vient du grand nombre de l'accueil.
function DayNumber({ days, size, glide }: { days: number; size: number; glide: boolean }) {
  const number = <RollNumber value={days} size={size} />;
  return glide ? <Glide id="num">{number}</Glide> : number;
}

export function DatesScreen({ partner, onBack }: Props) {
  const styles = useStyles();
  const { top } = useInsets();
  const bottom = useNavigationBarHeight();
  const { width, k, u } = useUnits();
  const onScroll = useLightScroll();
  const inFront = useInFront();
  const data = useDates();
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<{ mode: 'next' | 'date'; date: CoupleDate | null; at?: number } | null>(null);

  const update = (change: (current: CoupleDates) => Omit<CoupleDates, 'updatedAt'>) => {
    saveDates({ ...change(data), updatedAt: Date.now() });
    if (partner) chat.shareDates(partner.publicKey);
    haptics.success();
  };

  // La prochaine fois qu'on se voit, puis les autres, de la plus proche à la plus lointaine.
  const today = startOfDay(now);
  const next = data.next !== null && data.next >= today ? data.next : null;
  const lines = useMemo<Line[]>(() => {
    const others = data.dates.map((date) => ({ id: date.id, title: date.title, at: nextOccurrence(date, today), date })).sort((a, b) => Number(a.at < today) - Number(b.at < today) || a.at - b.at);
    return next === null ? others : [{ id: 'next', title: t('lumiere.onSeRevoit'), at: next, date: null }, ...others];
  }, [data.dates, next, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const place = Math.max(0, lines.findIndex((line) => line.id === picked));
  const chosen = lines[place] ?? null;

  // Les heures défilent sous la date choisie si elle a une heure (une journée entière n'en a pas).
  const counting = inFront && chosen !== null && chosen.at > now && !wholeDay(chosen.at);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), counting ? 1000 : 30_000);
    return () => clearInterval(timer);
  }, [counting]);
  const left = chosen && !wholeDay(chosen.at) ? Math.max(0, chosen.at - now) : 0;
  const clock =
    left > 0
      ? t('dates.restantDetail', {
          j: Math.floor(left / (24 * HOUR)),
          h: String(Math.floor((left % (24 * HOUR)) / HOUR)).padStart(2, '0'),
          m: String(Math.floor((left % HOUR) / 60_000)).padStart(2, '0'),
          s: String(Math.floor((left % 60_000) / 1000)).padStart(2, '0'),
        })
      : null;

  // La lumière passe juste sous le nombre de la date choisie.
  const listTop = top + 10 + 44 + 22;
  const before = lines.slice(0, place).reduce((sum, _line, index) => sum + lineSizes(place - index, k).height, 0);
  const under = lineSizes(0, k);
  const light: Light = chosen
    ? {
        arc: [0.3, u(listTop + before + under.top + under.number + 10 * k), -87, 0.4, 0.24, 0.035, 0.95, 0.95],
        idle: breath(0.7),
        glint: passing(8, 0.8),
        speed: 0.12,
      }
    : { arc: horizon(u(listTop + 250 * k)), idle: breath(0.7), glint: passing(8, 0.8), speed: 0.12 };

  const edit = (line: Line) => setEditing(line.date ? { mode: 'date', date: line.date } : { mode: 'next', date: { id: 'next', title: '', at: line.at, yearly: false } });
  const remove = (line: Line) => update((current) => (line.date ? { next: current.next, dates: current.dates.filter((item) => item.id !== line.id) } : { next: null, dates: current.dates }));
  const full = data.dates.length >= MAX_DATES;
  const add = (at?: number) => !full && setEditing({ mode: 'date', date: null, at });

  return (
    <View style={styles.screen}>
      <PageBackdrop page="dates" light={light} />
      <Reanimated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: top + 10, paddingBottom: bottom + 40, paddingHorizontal: SIDE }}>
        <Rise>
          <LightHeader title={t('dates.titre')} onBack={onBack} backLabel={t('commun.retour')}>
            <Round icon="plus" size={44} label={t('dates.ajouter')} disabled={full} onPress={() => add()} />
          </LightHeader>
        </Rise>
        <View style={styles.list}>
          {lines.map((line, index) => (
            <DateLine
              key={line.id}
              line={line}
              away={Math.abs(index - place)}
              index={index}
              k={k}
              now={now}
              clock={clock}
              onPress={() => {
                haptics.select();
                setPicked(line.id);
              }}
              onEdit={() => edit(line)}
              onDelete={() => remove(line)}
            />
          ))}
          {lines.length === 0 && (
            <Rise i={1} style={[styles.empty, { paddingTop: 96 * k }]}>
              <Text style={[styles.emptyTitle, { fontSize: 34 * k, lineHeight: 40 * k }]}>{t('dates.videTitre')}</Text>
              <Text style={styles.emptyText}>{t('dates.vide')}</Text>
            </Rise>
          )}
        </View>
        {next === null && (
          <Rise i={lines.length + 1} style={styles.choose}>
            <LightButton label={t('lumiere.choisirRetrouvailles')} icon="calendar" color="violet" onPress={() => setEditing({ mode: 'next', date: null })} />
          </Rise>
        )}

        <Rise i={lines.length + 2}>
          <Text style={styles.section}>{t('dates.cetteSemaine')}</Text>
          <View style={{ marginHorizontal: -12, width: width - SIDE * 2 + 24 }}>
            <WeekDrop today={today} litDays={new Set(data.dates.map((date) => startOfDay(nextOccurrence(date, now))))} nextDay={next !== null ? startOfDay(next) : null} onAdd={() => add()} onDrop={(day) => add(day)} />
          </View>
        </Rise>
      </Reanimated.ScrollView>
      {editing && (
        <DateSheet
          mode={editing.mode}
          initial={editing.date}
          initialAt={editing.at}
          onClose={() => setEditing(null)}
          onDelete={editing.date ? () => remove({ id: editing.date!.id, title: '', at: 0, date: editing.mode === 'next' ? null : editing.date }) : undefined}
          onSave={(date) => {
            setPicked(editing.mode === 'next' ? 'next' : date.id);
            update((current) =>
              editing.mode === 'next'
                ? { next: date.at, dates: current.dates }
                : { next: current.next, dates: current.dates.some((item) => item.id === date.id) ? current.dates.map((item) => (item.id === date.id ? date : item)) : [...current.dates, date] },
            );
          }}
        />
      )}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  // Transparent : la lumière de l'app passe derrière.
  screen: { flex: 1 },
  list: { marginTop: 22 },
  corner: { alignSelf: 'flex-start', transformOrigin: 'top left' },
  number: { position: 'absolute', left: 0 },
  words: { position: 'absolute' },
  lineTitle: { fontSize: TITLE, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2, color: fixed.light.ink },
  far: { fontWeight: '500' },
  lineDetail: { fontSize: SMALL, lineHeight: 24, color: fixed.light.label, fontVariant: ['tabular-nums'] },
  edit: { position: 'absolute', right: 0 },
  empty: { alignItems: 'center', gap: 10, paddingBottom: 90 },
  emptyTitle: { fontWeight: '500', letterSpacing: -1, color: fixed.light.ink, textAlign: 'center' },
  emptyText: { fontSize: 15, lineHeight: 21, color: fixed.light.soft, textAlign: 'center' },
  choose: { marginTop: 22 },
  section: { marginTop: 34, marginBottom: 12, fontSize: 15, fontWeight: '600', color: fixed.light.soft },
  sheetBody: { gap: 16, paddingTop: 12 },
  input: { height: 50, borderRadius: 16, paddingHorizontal: 16, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
  calendar: { gap: 6 },
  monthRow: { flexDirection: 'row', alignItems: 'center' },
  monthTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: colors.text, textTransform: 'capitalize' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 12, color: colors.textMuted, paddingVertical: 4, textTransform: 'uppercase' },
  cell: { width: `${100 / 7}%`, height: 42, alignItems: 'center', justifyContent: 'center' },
  day: { width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.transparent },
  daySelected: { backgroundColor: fixed.lilac },
  dayText: { fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  dayTextSelected: { color: colors.background, fontWeight: '700' },
  yearlyRow: { flexDirection: 'row', alignItems: 'center' },
  yearlyLabel: { flex: 1, fontSize: 15, color: colors.text },
}));

