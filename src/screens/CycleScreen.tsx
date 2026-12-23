import { ComponentRef, memo, useEffect, useRef, useState } from 'react';
import { fingerRect, showPopMenu } from '../components/popMenu';
import type { Rect } from './chat/types';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Droplet, Minus, Pill, Plus, Trash2 } from 'lucide-react-native';

import { chat } from '../chat/manager';
import { acceptedPairingFrom } from '../chat/database';
import { addMedDose, cycleOwner, cycleStats, CycleData, cycleSummary, deleteMedDose, deletePeriod, endPeriod, PainLevel, setCycleOwner, setCycleSettings, setPain, startPeriod, useCycle } from '../couple/cycle';
import { addDays, DAY_MS, dayInfo, dayKey, daysBetween, dayStart, MAX_CYCLE, MIN_CYCLE, Phase, sortedPeriods } from '../couple/cycleMath';
import { painLabel } from '../couple/cycleNotifications';
import { MEDS, recentDoses } from '../couple/meds';
import { MoodId, useMoods } from '../couple/mood';
import { MoodIcon } from '../components/MoodIcon';
import { haptics } from '../haptics';
import { Sheet } from '../components/Sheet';
import { EmptyState } from '../components/EmptyState';
import { IconButton, useInsets, useNavigationBarHeight } from '../components/ui';
import { dateLocale, t } from '../i18n';
import { FORCE, LENGTH, pulse, ring, type Light } from '../light/arcs';
import { Rise, useLightScroll, useUnits } from '../light/page';
import { LightButton, LightHeader, Round, SwapText } from '../light/parts';
import { Contact } from '../storage';
import { createStyles, fixed, useColors } from '../theme';
import { MonthPicker } from './DatesScreen';
import { getDisplayName } from '../chat/displayName';
import { PageBackdrop } from '../components/PageBackdrop';
import { cycleComet, CycleRing, dayAngle, RING_BOX, RING_RADIUS } from './cycle/CycleRing';

// Nébula : le suivi du cycle (planche « Une seule lumière ») : l'anneau des jours en haut, le nombre de jours avant
// les prochaines règles au milieu, puis, plus bas, le reste. Elle note ses règles (même en cours, en choisissant
// le jour où elles ont commencé), leur fin et sa douleur ; le calendrier montre chaque phase, notée ou prévue,
// aussi loin qu'on veut. Lui voit la même chose, sans rien modifier.
type Props = { partner: Contact | null; onBack: () => void };

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const SIDE = 20;
const NOTED_MS = 1800;
// Ce qui dépasse de la suite, sous les boutons : on voit que la page continue.
const PEEK = 58;
const PAIN_LEVELS: PainLevel[] = [0, 1, 2, 3];

function format(at: number, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(dateLocale(), options).format(at);
}

// Six semaines de sept jours.
const GRID_CELLS = 42;
const GRID_HEIGHT = 6 * 46;
// Une page lâchée après le quart de la largeur, ou lancée assez vite, passe au mois voisin.
const PAGE_COMMIT = 0.25;
const PAGE_FLING = 600;
const PAGE_TURN = { duration: 260, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };

const phaseLabel = (phase: Phase) => t(`cycle.phase_${phase}`);

// L'intensité d'une douleur, dessinée : quatre barres qui montent, autant d'allumées que le niveau.
function PainBars({ level, on }: { level: PainLevel; on: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3].map((step) => (
        <View key={step} style={[styles.bar, { height: 6 + step * 5 }, step <= level && (on ? styles.barOnSelected : styles.barOn)]} />
      ))}
    </View>
  );
}

// Un mois du calendrier, toujours sur six semaines (la hauteur ne saute pas d'un mois à l'autre).
// Mémorisé : pendant qu'on glisse, rien n'est recalculé, seul le ruban bouge.
const MonthGrid = memo(function MonthGrid({ month, data, now, width, onDay, onDayHold }: { month: number; data: CycleData; now: number; width: number; onDay: (day: number) => void; onDayHold?: (day: number, at: Rect) => void }) {
  const styles = useStyles();
  const { cycleLength, periodLength } = cycleStats(data);
  const first = new Date(month);
  const offset = (first.getDay() + 6) % 7;
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = Array.from({ length }, (_, index) => new Date(first.getFullYear(), first.getMonth(), index + 1).getTime());
  const cells = [...Array.from({ length: offset }, () => null), ...days, ...Array.from({ length: GRID_CELLS - offset - length }, () => null)];
  const today = dayStart(now);
  return (
    <View style={[styles.grid, { width }]}>
      {cells.map((at, index) => {
        if (at === null) return <View key={`e${index}`} style={styles.cell} />;
        const info = dayInfo(at, data.periods, cycleLength, periodLength, now);
        const pain = data.pain[dayKey(at)];
        const period = info?.phase === 'regles';
        const ovulation = info?.phase === 'ovulation';
        const solid = (period || ovulation) && !info?.predicted;
        return (
          <Pressable
            key={at}
            onPress={() => onDay(at)}
            onLongPress={onDayHold ? (event) => onDayHold(at, fingerRect(event)) : undefined}
            accessibilityRole="button"
            accessibilityLabel={`${format(at, { day: 'numeric', month: 'long' })}${info ? ` · ${phaseLabel(info.phase)}${info.predicted ? ` (${t('cycle.prevu')})` : ''}` : ''}`}
            style={styles.cell}
          >
            {/* Jamais fusionnée par React Native (sinon le rond sortait carré). */}
            <View
              collapsable={false}
              style={[
                styles.day,
                info?.phase === 'fertile' && styles.dayFertile,
                period && (info?.predicted ? styles.dayPeriodPredicted : styles.dayPeriod),
                ovulation && (info?.predicted ? styles.dayOvulationPredicted : styles.dayOvulation),
              ]}
            >
              <Text style={[styles.dayText, solid && styles.dayTextOn, at === today && styles.dayTextToday, at < today && !info && styles.dayTextPast]}>{new Date(at).getDate()}</Text>
            </View>
            {at === today ? <View style={styles.todayMark} /> : pain !== undefined && pain > 0 ? <View style={styles.painMark} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
});

// Le numéro d'un mois (année × 12 + mois) : sa place sur le ruban du calendrier.
const monthNumber = (month: number) => {
  const date = new Date(month);
  return date.getFullYear() * 12 + date.getMonth();
};
const PRERENDERED = [-2, -1, 0, 1, 2];

const monthAfter = (month: number, step: number) => {
  const date = new Date(month);
  return new Date(date.getFullYear(), date.getMonth() + step, 1).getTime();
};

// Le calendrier du cycle : un mois, ses flèches (sans fin dans les deux sens), chaque jour teinté par sa
// phase. Règles notées : rose plein ; prévues : anneau rose. Ovulation : lilas plein ; fertile : lilas pâle.
// Aujourd'hui : le chiffre en gras, souligné.
// Le mois suit le doigt, comme une page : les mois voisins sont déjà dessinés de part et d'autre, le
// glissé se fait sur le fil de l'interface, et le mois ne change qu'une fois la page posée.
function CycleCalendar({ data, now, onDay, onDayHold }: { data: CycleData; now: number; onDay: (day: number) => void; onDayHold?: (day: number, at: Rect) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [month, setMonth] = useState(() => {
    const date = new Date(now);
    return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  });
  const weekdays = Array.from({ length: 7 }, (_, index) => format(new Date(2024, 0, 1 + index).getTime(), { weekday: 'narrow' }));
  const [width, setWidth] = useState(0);
  const pageWidth = useSharedValue(0);
  // Chaque mois a une place fixe sur le ruban (son numéro depuis le mois d'ouverture) et garde la même
  // vue d'un rendu à l'autre (clé stable) : tourner la page ne fait que déplacer le ruban. Avant, le ruban
  // était recentré après le changement de mois ; ce recentrage et le nouveau rendu n'arrivaient pas dans
  // la même image, et l'ancien mois réapparaissait un instant.
  const origin = useRef(monthNumber(month)).current;
  const index = monthNumber(month) - origin;
  // La page posée (côté interface) et le déplacement sous le doigt.
  const page = useSharedValue(index);
  const offset = useSharedValue(0);
  const turning = useSharedValue(false);
  const commit = (step: number) => {
    haptics.select();
    setMonth((current) => monthAfter(current, step));
  };
  const turn = (step: number) => {
    'worklet';
    turning.set(true);
    offset.set(
      withTiming(-step * pageWidth.get(), PAGE_TURN, (finished) => {
        if (!finished) return;
        // Dans la même image : la page avance et le déplacement revient à zéro, sans attendre React.
        page.set(page.get() + step);
        offset.set(0);
        turning.set(false);
        scheduleOnRN(commit, step);
      }),
    );
  };
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (event) => {
      'worklet';
      if (!turning.get()) offset.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      if (turning.get()) return;
      const page = pageWidth.get();
      const step = event.translationX < -page * PAGE_COMMIT || event.velocityX < -PAGE_FLING ? 1 : event.translationX > page * PAGE_COMMIT || event.velocityX > PAGE_FLING ? -1 : 0;
      if (step === 0) offset.set(withTiming(0, PAGE_TURN));
      else turn(step);
    },
  });
  const ribbon = useAnimatedStyle(() => ({ transform: [{ translateX: -page.get() * pageWidth.get() + offset.get() }] }));
  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <IconButton onPress={() => !turning.get() && turn(-1)} label={t('dates.moisPrecedent')}>
          <ChevronLeft size={20} color={colors.text} strokeWidth={1.8} />
        </IconButton>
        <Text style={styles.monthTitle}>{format(month, { month: 'long', year: 'numeric' })}</Text>
        <IconButton onPress={() => !turning.get() && turn(1)} label={t('dates.moisSuivant')}>
          <ChevronRight size={20} color={colors.text} strokeWidth={1.8} />
        </IconButton>
      </View>
      <View style={styles.grid}>
        {weekdays.map((day, index) => (
          <Text key={`w${index}`} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>
      <GestureDetector gesture={pan}>
        <View
          style={styles.pager}
          onLayout={(event) => {
            const measured = event.nativeEvent.layout.width;
            pageWidth.set(measured);
            setWidth(measured);
          }}
        >
          {width > 0 && (
            <Reanimated.View style={[styles.ribbon, ribbon]}>
              {/* Deux mois déjà dessinés de chaque côté : la page suivante est prête avant d'y arriver. */}
              {PRERENDERED.map((step) => (
                <View key={index + step} style={[styles.page, { left: (index + step) * width, width }]}>
                  <MonthGrid month={monthAfter(month, step)} data={data} now={now} width={width} onDay={onDay} onDayHold={onDayHold} />
                </View>
              ))}
            </Reanimated.View>
          )}
        </View>
      </GestureDetector>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.dayPeriod]} />
          <Text style={styles.legendText}>{t('cycle.legendeRegles')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.dayPeriodPredicted]} />
          <Text style={styles.legendText}>{t('cycle.legendePrevues')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.dayFertile]} />
          <Text style={styles.legendText}>{t('cycle.phase_fertile')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.dayOvulation]} />
          <Text style={styles.legendText}>{t('cycle.phase_ovulation')}</Text>
        </View>
      </View>
    </View>
  );
}

const clock = (at: number) => format(at, { hour: '2-digit', minute: '2-digit' });

// Nébula : les médicaments pris (planche « Cycle »). Elle touche celui qu'elle vient de prendre ; chaque
// dernière prise dit quand elle pourra en reprendre (une notification l'en prévient, avec « Je l'ai
// pris »). Lui voit la même liste, sans pouvoir rien toucher.
function MedsSection({ data, canEdit, now, onChange }: { data: CycleData; canEdit: boolean; now: number; onChange: (action: () => void) => void }) {
  const styles = useStyles();
  const colors = useColors();
  // Seules les prises des 12 dernières heures : une prise ancienne ne reste plus « Tu peux en reprendre ».
  const doses = recentDoses(data.meds ?? [], now);
  return (
    <>
      <Text style={styles.section}>{canEdit ? t('meds.question') : t('meds.titre')}</Text>
      {canEdit && (
        <View style={styles.medChips}>
          {MEDS.map((med) => (
            <Pressable
              key={med.id}
              onPress={() => onChange(() => addMedDose(med.id))}
              accessibilityRole="button"
              accessibilityLabel={`${t(`meds.${med.id}`)}, ${t('meds.intervalle', { n: med.hours })}`}
              style={({ pressed }) => [styles.medChip, pressed && styles.pressed]}
            >
              <Pill size={16} color={fixed.lilac} strokeWidth={1.8} />
              <View>
                <Text style={styles.medChipLabel}>{t(`meds.${med.id}`)}</Text>
                <Text style={styles.medChipSub}>{t('meds.intervalle', { n: med.hours })}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[styles.list, canEdit && styles.medList]}>
        {doses.length === 0 ? (
          <EmptyState compact label={canEdit ? t('meds.aucun') : t('meds.aucunLui')} />
        ) : (
          doses.map((dose, index) => {
            const ready = dose.next <= now;
            return (
              <Pressable
                key={`${dose.med}-${dose.at}`}
                disabled={!canEdit}
                onLongPress={(event) => showPopMenu(fingerRect(event), [{ icon: Trash2, label: t('meds.supprimerTitre'), danger: true, onPress: () => onChange(() => deleteMedDose(dose.at, dose.med)) }])}
                style={[styles.row, index > 0 && styles.rowBorder]}
              >
                <View style={styles.rowIcon}>
                  <Pill size={18} color={ready ? fixed.lilac : colors.textMuted} strokeWidth={1.8} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>{t(`meds.${dose.med}`)}</Text>
                  <Text style={styles.rowDate}>
                    {`${t('meds.pris', { heure: clock(dose.at) })} · ${
                      ready ? (canEdit ? t('meds.possible') : t('meds.possibleLui')) : canEdit ? t('meds.reprendre', { heure: clock(dose.next) }) : t('meds.reprendreLui', { heure: clock(dose.next) })
                    }`}
                  </Text>
                </View>
              </Pressable>
            );
          })
        )}
      </View>
      <Text style={styles.note}>{t('meds.notice')}</Text>
    </>
  );
}

// La fiche d'un jour du calendrier : sa phase, la douleur (modifiable par elle pour un jour passé ou
// aujourd'hui), les médicaments pris ce jour-là et l'humeur notée ce jour-là.
function DayDetail({ day, data, canEdit, now, name, onClose, onChange }: { day: number; data: CycleData; canEdit: boolean; now: number; name: string; onClose: () => void; onChange: (action: () => void) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const moods = useMoods();
  const { cycleLength, periodLength } = cycleStats(data);
  const info = dayInfo(day, data.periods, cycleLength, periodLength, now);
  const key = dayKey(day);
  const pain = data.pain[key];
  const doses = (data.meds ?? []).filter((dose) => dayKey(dose.at) === key);
  const dayMoods = [
    moods.mine && dayKey(moods.mine.at) === key ? { who: t('pense.toi'), mood: moods.mine.mood } : null,
    moods.theirs && dayKey(moods.theirs.at) === key ? { who: name, mood: moods.theirs.mood } : null,
  ].filter((item): item is { who: string; mood: MoodId } => item !== null);
  const past = dayStart(day) <= dayStart(now);
  return (
    <Sheet title={format(day, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={onClose}>
      {() => (
        <View style={styles.dayBody}>
          <View style={styles.dayPhase}>
            <View style={[styles.legendSwatch, info?.phase === 'regles' ? styles.dayPeriod : info?.phase === 'ovulation' ? styles.dayOvulation : info?.phase === 'fertile' ? styles.dayFertile : styles.dayNeutral]} />
            <Text style={styles.rowTitleFlex}>
              {info ? `${phaseLabel(info.phase)}${info.predicted ? ` (${t('cycle.prevu')})` : ''} · ${t('cycle.jourDuCycle', { n: info.cycleDay })}` : t('cycle.pasDeDonnees')}
            </Text>
          </View>
          <Text style={styles.cap}>{t('cycle.douleurTitre')}</Text>
          {canEdit && past ? (
            <View style={styles.pains}>
              {PAIN_LEVELS.map((level) => (
                <Pressable key={level} onPress={() => onChange(() => setPain(day, level))} accessibilityRole="radio" accessibilityState={{ checked: pain === level }} accessibilityLabel={painLabel(level)} style={[styles.pain, pain === level && styles.painSelected]}>
                  <PainBars level={level} on={pain === level} />
                  <Text style={[styles.painLabel, pain === level && styles.painLabelSelected]}>{painLabel(level)}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.rowDate}>{pain !== undefined ? painLabel(pain) : t('cycle.rienNote')}</Text>
          )}
          <Text style={styles.cap}>{t('meds.titre')}</Text>
          {doses.length === 0 ? (
            <Text style={styles.rowDate}>{t('cycle.rienNote')}</Text>
          ) : (
            doses.map((dose) => (
              <View key={`${dose.med}-${dose.at}`} style={styles.dayLine}>
                <Pill size={16} color={fixed.lilac} strokeWidth={1.8} />
                <Text style={styles.rowTitleFlex}>{t(`meds.${dose.med}`)}</Text>
                <Text style={styles.rowDate}>{clock(dose.at)}</Text>
              </View>
            ))
          )}
          <Text style={styles.cap}>{t('humeur.titre')}</Text>
          {dayMoods.length === 0 ? (
            <Text style={styles.rowDate}>{t('cycle.rienNote')}</Text>
          ) : (
            dayMoods.map((item) => (
              <View key={item.who} style={styles.dayLine}>
                <MoodIcon mood={item.mood} size={16} color={colors.text} />
                <Text style={styles.rowTitleFlex}>{`${item.who} · ${t(`humeur.${item.mood}`)}`}</Text>
              </View>
            ))
          )}
        </View>
      )}
    </Sheet>
  );
}

// Choisir un jour (début ou fin des règles) dans une feuille.
function DaySheet({ title, initial, onClose, onSave }: { title: string; initial: number; onClose: () => void; onSave: (day: number) => void }) {
  const styles = useStyles();
  const [day, setDay] = useState(initial);
  const future = dayStart(day) > dayStart(Date.now());
  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <View style={styles.sheetBody}>
          <MonthPicker value={day} onChange={setDay} />
          {future && <Text style={styles.hint}>{t('cycle.pasDansLeFutur')}</Text>}
          <LightButton label={t('dates.enregistrer')} icon="check" color="violet" onSheet disabled={future} onPress={() => close(() => onSave(day))} />
        </View>
      )}
    </Sheet>
  );
}

function Stepper({ label, value, min, max, first, onChange }: { label: string; value: number; min: number; max: number; first: boolean; onChange: (value: number) => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.row, !first && styles.rowBorder]}>
      <Text style={styles.rowTitleFlex}>{label}</Text>
      <IconButton onPress={() => value > min && onChange(value - 1)} label={t('cycle.moins')}>
        <Minus size={18} color={value > min ? colors.text : colors.disabled} strokeWidth={1.8} />
      </IconButton>
      <Text style={styles.stepperValue}>{t('cycle.nJours', { n: value })}</Text>
      <IconButton onPress={() => value < max && onChange(value + 1)} label={t('cycle.plus')}>
        <Plus size={18} color={value < max ? colors.text : colors.disabled} strokeWidth={1.8} />
      </IconButton>
    </View>
  );
}

// Ce qui se passe ce jour-là, en mots simples.
const phaseText: Record<Phase, () => string> = {
  regles: () => t('lumiere.pendantRegles'),
  folliculaire: () => t('lumiere.apresRegles'),
  fertile: () => t('lumiere.periodeFertile'),
  ovulation: () => t('cycle.phase_ovulation'),
  luteale: () => t('lumiere.avantRegles'),
};

export function CycleScreen({ partner, onBack }: Props) {
  const styles = useStyles();
  const { top } = useInsets();
  const bottom = useNavigationBarHeight();
  const { height, k, u } = useUnits();
  const onScroll = useLightScroll();
  const data = useCycle();
  const [now] = useState(() => Date.now());
  const [sheet, setSheet] = useState<'start' | 'end' | null>(null);
  const name = partner ? getDisplayName(partner.publicKey, partner.name) : '';
  const summary = cycleSummary(data, now);
  // Lui voit son cycle à elle sans le modifier. Tant que rien n'est noté, le téléphone qui a accepté la
  // liaison (le sien) propose de noter ; l'autre attend, sans bouton.
  const owner = cycleOwner(data, partner ? acceptedPairingFrom(partner.publicKey) : true);
  const canEdit = owner === 'me';
  const today = dayStart(now);
  const info = dayInfo(today, data.periods, summary.cycleLength, summary.periodLength, now);

  // L'anneau : les jours du cycle d'aujourd'hui, et celui qu'on y a choisi (null : aujourd'hui).
  const days = Math.max(summary.cycleLength, info?.cycleDay ?? 1);
  const todayDay = info?.cycleDay ?? null;
  const [picked, setPicked] = useState<number | null>(null);
  const day = todayDay === null ? null : Math.min(picked ?? todayDay, days);
  const dateOf = (cycleDay: number) => addDays(today, cycleDay - (todayDay ?? 1));
  const phases = Array.from({ length: days }, (_, index) => (todayDay === null ? null : (dayInfo(dateOf(index + 1), data.periods, summary.cycleLength, summary.periodLength, now)?.phase ?? null)));
  const away = day === null || todayDay === null ? 0 : day - todayDay;
  const chosenDate = day === null ? today : dateOf(day);
  const phase = day === null ? null : phases[day - 1];
  const lastStart = sortedPeriods(data.periods).at(-1)?.start;
  const lateBy = summary.late && away === 0 && lastStart !== undefined ? daysBetween(addDays(lastStart, summary.cycleLength), today) : 0;

  const center =
    day === null
      ? { above: t('cycle.rienNote'), number: null, below: '' }
      : lateBy > 0
        ? { above: t('lumiere.enRetardDe'), number: lateBy, below: lateBy > 1 ? t('lumiere.jours') : t('lumiere.jour') }
        : phase === 'regles'
          ? { above: t('lumiere.reglesJour'), number: day, below: t('lumiere.surJours', { n: Math.max(day, summary.periodLength) }) }
          : { above: t('lumiere.reglesDans'), number: days + 1 - day, below: days + 1 - day > 1 ? t('lumiere.jours') : t('lumiere.jour') };
  const headline =
    day === null
      ? canEdit
        ? t('cycle.commencer')
        : t('cycle.sousTitreLui', { nom: name })
      : away === 0
        ? t('lumiere.aujourdhuiJour', { n: day })
        : away > 0
          ? t(away > 1 ? 'lumiere.dansJours' : 'lumiere.dansJour', { n: away, jour: day })
          : t(away < -1 ? 'lumiere.ilYaJours' : 'lumiere.ilYaJour', { n: -away, jour: day });
  const subline =
    day === null
      ? canEdit
        ? t('cycle.introElle')
        : t('cycle.introLui', { nom: name })
      : away !== 0
        ? `${phase ? `${phaseText[phase]()}, ` : ''}${format(chosenDate, { weekday: 'long', day: 'numeric', month: 'long' })}`
        : summary.current
          ? t('cycle.finPrevue', { n: Math.max(1, summary.periodLength - (summary.currentDay ?? 1) + 1) })
          : lateBy > 0
            ? t('lumiere.prevuesLe', { jour: format(addDays(today, -lateBy), { day: 'numeric', month: 'long' }) })
            : `${phase ? `${phaseText[phase]()}, ` : ''}${lowerFirst(t('lumiere.prevuesLe', { jour: format(summary.next ?? today, { day: 'numeric', month: 'long' }) }))}`;

  // L'arc de lumière est posé sur le jour choisi ; un reflet en part jusqu'aux prochaines règles.
  const box = RING_BOX * k;
  const radius = u(RING_RADIUS * k);
  const light: Light = {
    arc: ring(u(top + 10 + 44 + 12 + box / 2), radius, 0.42, 1.05, dayAngle(day ?? 1, days)),
    color: 'rose',
    idle: [...pulse(LENGTH, 0.14, 6), ...pulse(FORCE, 0.12, 6)],
    glint: day === null ? undefined : cycleComet(day, days, radius),
    speed: picked === null ? undefined : 0.2,
  };

  // Pincer l'anneau, ou le rond du haut, descend au calendrier du mois.
  const scrollRef = useRef<ComponentRef<typeof Reanimated.ScrollView>>(null);
  const calendarY = useRef(0);
  const toCalendar = () => {
    haptics.select();
    scrollRef.current?.scrollTo({ y: Math.max(0, calendarY.current - top - 12), animated: true });
  };

  const change = (action: () => void) => {
    action();
    if (partner) chat.shareCycle(partner.publicKey);
    haptics.success();
  };
  // « C'est noté », un moment, sur le bouton.
  const [noted, setNoted] = useState(false);
  useEffect(() => {
    if (!noted) return;
    const timer = setTimeout(() => setNoted(false), NOTED_MS);
    return () => clearTimeout(timer);
  }, [noted]);
  const note = () => {
    if (noted) return;
    change(() => (summary.current ? endPeriod(chosenDate) : startPeriod(away === 0 ? now : chosenDate, 'me')));
    setPicked(null);
    setNoted(true);
  };

  // Nébula : un jour touché ouvre sa fiche (phase, douleur, médicaments, humeur).
  const [openDay, setOpenDay] = useState<number | null>(null);
  const onDay = (day: number) => setOpenDay(day);
  // Appui long sur un jour : le menu sort du jour (planche « Interactions ») : noter le début ou la fin
  // des règles ce jour-là, sans passer par la feuille.
  const onDayHold = (day: number, at: Rect) =>
    showPopMenu(at, [
      { icon: Droplet, label: t('cycle.menuDebut'), onPress: () => change(() => startPeriod(day, 'me')) },
      ...(summary.current ? [{ icon: Check, label: t('cycle.menuFin'), onPress: () => change(() => endPeriod(day)) }] : []),
      { icon: CalendarDays, label: t('cycle.menuVoir'), onPress: () => setOpenDay(day) },
    ]);

  const history = sortedPeriods(data.periods).reverse().slice(0, 8);
  const hasCalendar = canEdit || data.periods.length > 0;

  return (
    <View style={styles.screen}>
      <PageBackdrop page="cycle" light={light} />
      <Reanimated.ScrollView ref={scrollRef} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: top + 10, paddingBottom: bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ minHeight: height - top - 10 - bottom - PEEK }}>
          <Rise style={styles.side}>
            <LightHeader title={owner === 'partner' && name ? t('cycle.sousTitreLui', { nom: name }) : t('cycle.titre')} onBack={onBack} backLabel={t('commun.retour')}>
              {hasCalendar && <Round icon="calendar" size={44} label={t('cycle.calendrier')} onPress={toCalendar} />}
            </LightHeader>
          </Rise>
          <Rise i={1} style={styles.ringBox}>
            <CycleRing k={k} radius={radius} phases={phases} day={day} {...center} onDay={setPicked} onCenter={() => setPicked(null)} onCalendar={toCalendar} />
          </Rise>
          <Rise i={2} style={styles.today}>
            <SwapText text={headline} style={styles.headline} numberOfLines={1} />
            <SwapText text={subline} style={styles.subline} />
          </Rise>
          <View style={styles.space} />
          {canEdit && (
            <Rise i={3} style={styles.actions}>
              <LightButton
                label={noted ? t('lumiere.cestNote') : summary.current ? t('cycle.terminees') : t('lumiere.ontCommence')}
                icon={noted ? 'check' : 'drop'}
                color="rose"
                disabled={away > 0}
                onPress={note}
              />
              <LightButton label={t('lumiere.noterDouleur')} icon="heart" disabled={away > 0} onPress={() => setOpenDay(chosenDate)} />
              <Pressable onPress={() => (away !== 0 ? setPicked(null) : setSheet(summary.current ? 'end' : 'start'))} accessibilityRole="button" hitSlop={8} style={styles.link}>
                <SwapText text={away !== 0 ? t('lumiere.revenirAujourdhui') : t('cycle.autreJour')} style={styles.linkText} />
              </Pressable>
            </Rise>
          )}
        </View>

        {(summary.current || summary.painToday !== null) && (
          <>
            <Text style={styles.section}>{canEdit ? t('cycle.douleurQuestion') : t('cycle.douleurLui', { nom: name })}</Text>
            <View style={styles.list}>
              {canEdit ? (
                <View style={styles.pains}>
                  {PAIN_LEVELS.map((level) => {
                    const selected = summary.painToday === level;
                    return (
                      <Pressable
                        key={level}
                        onPress={() => change(() => setPain(now, level))}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        accessibilityLabel={painLabel(level)}
                        style={({ pressed }) => [styles.pain, selected && styles.painSelected, pressed && styles.pressed]}
                      >
                        <PainBars level={level} on={selected} />
                        <Text style={[styles.painLabel, selected && styles.painLabelSelected]}>{painLabel(level)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.row}>
                  {summary.painToday !== null && <PainBars level={summary.painToday} on={false} />}
                  <Text style={styles.rowTitleFlex}>{summary.painToday !== null ? painLabel(summary.painToday) : t('cycle.douleurInconnue')}</Text>
                </View>
              )}
            </View>
          </>
        )}

        {(canEdit || (data.meds ?? []).length > 0) && <MedsSection data={data} canEdit={canEdit} now={now} onChange={change} />}

        {hasCalendar && (
          <>
            <Text style={styles.section} onLayout={(event) => (calendarY.current = event.nativeEvent.layout.y)}>
              {t('cycle.calendrier')}
            </Text>
            <View style={styles.list}>
              <CycleCalendar data={data} now={now} onDay={onDay} onDayHold={canEdit ? onDayHold : undefined} />
            </View>
          </>
        )}

        {history.length > 0 && (
          <>
            <Text style={styles.section}>{t('cycle.historique')}</Text>
            <View style={styles.list}>
              {history.map((period, index) => {
                const end = period.end ?? today;
                const days = Math.round((dayStart(end) - period.start) / DAY_MS) + 1;
                return (
                  <Pressable
                    key={period.start}
                    disabled={!canEdit}
                    onLongPress={(event) => showPopMenu(fingerRect(event), [{ icon: Trash2, label: t('cycle.supprimerTitre'), danger: true, onPress: () => change(() => deletePeriod(period.start)) }])}
                    style={[styles.row, index > 0 && styles.rowBorder]}
                  >
                    <View style={styles.rowIcon}>
                      <Droplet size={18} color={fixed.cycle.period} strokeWidth={1.8} />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>{format(period.start, { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
                      <Text style={styles.rowDate}>{period.end === null ? t('cycle.enCours') : t('cycle.nJours', { n: days })}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {canEdit && <Text style={styles.note}>{t('cycle.supprimerIndice')}</Text>}
          </>
        )}

        {data.periods.length > 0 && (
          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text style={styles.statNumber}>{summary.cycleLength}</Text>
              <Text style={styles.statLabel}>{t('cycle.statCycle')}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statNumber}>{summary.periodLength}</Text>
              <Text style={styles.statLabel}>{t('cycle.statRegles')}</Text>
            </View>
          </View>
        )}

        {canEdit && (
          <>
            <Text style={styles.section}>{t('cycle.reglages')}</Text>
            <View style={styles.list}>
              <Stepper first label={t('cycle.reglageCycle')} value={data.cycleLength} min={MIN_CYCLE} max={MAX_CYCLE} onChange={(value) => change(() => setCycleSettings(value, data.periodLength))} />
              <Stepper first={false} label={t('cycle.reglageRegles')} value={data.periodLength} min={1} max={10} onChange={(value) => change(() => setCycleSettings(data.cycleLength, value))} />
            </View>
            <Text style={styles.note}>{t('cycle.moyennesAide')}</Text>
          </>
        )}
        <Text style={styles.footer}>{t('cycle.prive')}</Text>
        {/* Rien n'est noté et ce téléphone attend : si les rôles sont inversés, on corrige d'un appui. */}
        {!canEdit && data.owner === null && data.periods.length === 0 && (
          <Pressable onPress={() => change(() => setCycleOwner('me'))} hitSlop={8} style={styles.ownerLink} accessibilityRole="button">
            <Text style={styles.ownerLinkText}>{t('cycle.cEstMoi')}</Text>
          </Pressable>
        )}
      </Reanimated.ScrollView>

      {openDay !== null && <DayDetail day={openDay} data={data} canEdit={canEdit} now={now} name={name} onClose={() => setOpenDay(null)} onChange={change} />}
      {sheet === 'start' && <DaySheet title={t('cycle.debutTitre')} initial={now} onClose={() => setSheet(null)} onSave={(day) => change(() => startPeriod(day, 'me'))} />}
      {sheet === 'end' && <DaySheet title={t('cycle.finTitre')} initial={now} onClose={() => setSheet(null)} onSave={(day) => change(() => endPeriod(day))} />}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  // Transparent : la lumière de l'app passe derrière.
  screen: { flex: 1 },
  side: { paddingHorizontal: SIDE },
  ringBox: { marginTop: 12, alignItems: 'center' },
  today: { marginTop: 26, paddingHorizontal: SIDE, alignItems: 'center' },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3, color: fixed.light.ink, textAlign: 'center' },
  subline: { marginTop: 2, fontSize: 15, lineHeight: 21, color: fixed.light.soft, textAlign: 'center' },
  space: { flex: 1, minHeight: 24 },
  actions: { gap: 10, paddingHorizontal: SIDE },
  link: { alignSelf: 'center', paddingVertical: 8 },
  linkText: { fontSize: 15, fontWeight: '500', color: fixed.light.label },
  ownerLink: { alignSelf: 'center', paddingVertical: 10 },
  ownerLinkText: { fontSize: 13, color: colors.textMuted, textDecorationLine: 'underline' },
  cap: { fontSize: 14, fontWeight: '600', color: fixed.light.soft },
  section: { paddingTop: 28, paddingHorizontal: SIDE, paddingBottom: 8, fontSize: 15, fontWeight: '600', color: fixed.light.soft },
  list: { marginHorizontal: SIDE },
  dayBody: { gap: 10, paddingTop: 8, paddingBottom: 8 },
  dayPhase: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  dayNeutral: { backgroundColor: fixed.ringTrack },
  dayLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  medChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: SIDE, marginBottom: 10 },
  medChip: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 26, backgroundColor: fixed.light.raised, minHeight: 52 },
  medChipLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  medChipSub: { fontSize: 12, color: colors.textMuted },
  medList: {},
  note: { paddingTop: 8, paddingHorizontal: SIDE, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  pains: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  pain: { flex: 1, alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 12, borderRadius: 22, backgroundColor: fixed.light.raised },
  painSelected: { backgroundColor: fixed.light.ink },
  painLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  painLabelSelected: { color: fixed.light.onInk },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 21 },
  bar: { width: 5, borderRadius: 2.5, backgroundColor: fixed.ringTrack },
  barOn: { backgroundColor: fixed.cycle.period },
  barOnSelected: { backgroundColor: fixed.cycle.period },
  calendar: { gap: 6 },
  monthRow: { flexDirection: 'row', alignItems: 'center' },
  monthTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: colors.text, textTransform: 'capitalize' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  pager: { height: GRID_HEIGHT, overflow: 'hidden' },
  ribbon: { ...StyleSheet.absoluteFill },
  page: { position: 'absolute', top: 0, bottom: 0 },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 12, color: colors.textMuted, paddingVertical: 4, textTransform: 'uppercase' },
  cell: { width: `${100 / 7}%`, height: 46, alignItems: 'center', justifyContent: 'center' },
  day: { width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.transparent },
  dayPeriod: { backgroundColor: fixed.cycle.period },
  dayPeriodPredicted: { borderWidth: 1.5, borderColor: fixed.cycle.period, backgroundColor: fixed.cycle.periodSoft },
  dayFertile: { backgroundColor: fixed.cycle.fertile },
  dayOvulation: { backgroundColor: fixed.cycle.ovulation },
  dayOvulationPredicted: { borderWidth: 1.5, borderColor: fixed.cycle.ovulation, backgroundColor: fixed.cycle.fertile },
  dayText: { fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  dayTextOn: { color: fixed.cycle.onPeriod, fontWeight: '700' },
  dayTextToday: { fontWeight: '700' },
  dayTextPast: { color: colors.textMuted },
  todayMark: { position: 'absolute', bottom: 2, width: 12, height: 2, borderRadius: 1, backgroundColor: colors.text },
  painMark: { position: 'absolute', bottom: 2, width: 4, height: 4, borderRadius: 2, backgroundColor: fixed.cycle.period },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 8, paddingTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 14, height: 14, borderRadius: 7 },
  legendText: { fontSize: 12, color: fixed.mutedLight },
  rowBorder: { borderTopWidth: 1, borderTopColor: fixed.light.line },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowIcon: { width: 24, alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowTitleFlex: { flex: 1, fontSize: 15, color: colors.text },
  rowDate: { fontSize: 13, color: colors.textMuted },
  stepperValue: { minWidth: 56, textAlign: 'center', fontSize: 15, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', gap: 24, marginTop: 28, marginHorizontal: SIDE },
  stat: { flex: 1 },
  statNumber: { fontSize: 42, lineHeight: 46, fontWeight: '500', letterSpacing: -2, color: fixed.light.ink },
  statLabel: { fontSize: 13, lineHeight: 18, color: fixed.light.soft },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  footer: { fontSize: 12, lineHeight: 17, color: colors.textMuted, textAlign: 'center', paddingHorizontal: 28, paddingTop: 24 },
  sheetBody: { gap: 16, paddingTop: 12 },
}));
