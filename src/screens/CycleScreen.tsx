import { ComponentRef, memo, useRef, useState } from 'react';
import { fingerRect, showPopMenu } from '../components/popMenu';
import type { Rect } from './chat/types';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { ArrowLeft, CalendarDays, Check, ChevronLeft, ChevronRight, Droplet, Minus, Pill, Plus, Trash2 } from 'lucide-react-native';

import { chat } from '../chat/manager';
import { acceptedPairingFrom } from '../chat/database';
import { addMedDose, cycleOwner, cycleStats, CycleData, cycleSummary, deleteMedDose, deletePeriod, endPeriod, PainLevel, setCycleOwner, setCycleSettings, setPain, startPeriod, useCycle } from '../couple/cycle';
import { DAY_MS, dayInfo, dayKey, dayStart, MAX_CYCLE, MIN_CYCLE, Phase, sortedPeriods } from '../couple/cycleMath';
import { painLabel } from '../couple/cycleNotifications';
import { MEDS, recentDoses } from '../couple/meds';
import { MoodId, useMoods } from '../couple/mood';
import { MoodIcon } from '../components/MoodIcon';
import { haptics } from '../haptics';
import { Sheet } from '../components/Sheet';
import { EmptyState } from '../components/EmptyState';
import { IconButton, useInsets } from '../components/ui';
import { GrainButton } from '../components/nebula';
import { dateLocale, t } from '../i18n';
import { enterUp } from '../motion';
import { Contact } from '../storage';
import { createStyles, fixed, useColors } from '../theme';
import { MonthPicker } from './DatesScreen';
import { getDisplayName } from '../chat/displayName';
import { PageBackdrop } from '../components/PageBackdrop';
import { CycleRing } from './cycle/CycleRing';

// Nébula : le suivi du cycle (carte « Cycle » de l'onglet Nous), sur le modèle de la planche « Nos dates » :
// un anneau en haut (le jour du cycle), puis des listes sur fond de surface. Elle note ses règles (même
// en cours, en choisissant le jour où elles ont commencé), leur fin et sa douleur ; le calendrier montre
// chaque phase, notée ou prévue, aussi loin qu'on veut. Lui voit la même chose, sans rien modifier.
type Props = { partner: Contact | null; onBack: () => void };

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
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
          <GrainButton label={t('dates.enregistrer')} disabled={future} onPress={() => close(() => onSave(day))} />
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

export function CycleScreen({ partner, onBack }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { top } = useInsets();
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

  // Planche 09 : le grand anneau de crans (voir cycle/CycleRing.tsx) ; pincer ou toucher la légende
  // « Pincer : calendrier » descend au calendrier du mois.
  const { width: screenWidth } = useWindowDimensions();
  const ringSize = Math.min(screenWidth - 48, 300);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const calendarY = useRef(0);
  const toCalendar = () => {
    haptics.select();
    scrollRef.current?.scrollTo({ y: Math.max(0, calendarY.current - 12), animated: true });
  };

  const change = (action: () => void) => {
    action();
    if (partner) chat.shareCycle(partner.publicKey);
    haptics.success();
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

  const headline = summary.current
    ? t('cycle.phase_regles')
    : summary.late
      ? t('cycle.enRetard')
      : summary.daysToNext === null
        ? t('cycle.commencer')
        : summary.daysToNext === 0
          ? t('cycle.prevuesAujourdhui')
          : t('cycle.reglesDans', { n: summary.daysToNext });
  const subline = summary.current
    ? t('cycle.finPrevue', { n: Math.max(1, summary.periodLength - (summary.currentDay ?? 1) + 1) })
    : summary.next !== null
      ? `${info ? `${phaseLabel(info.phase)} · ` : ''}${t('cycle.prevuesLe', { jour: format(summary.next, { day: 'numeric', month: 'long' }) })}`
      : canEdit
        ? t('cycle.introElle')
        : t('cycle.introLui', { nom: name });

  const history = sortedPeriods(data.periods).reverse().slice(0, 8);

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <PageBackdrop page="cycle" />
      <View style={styles.header}>
        <IconButton onPress={onBack} label={t('commun.retour')}>
          <ArrowLeft size={22} color={colors.text} strokeWidth={1.8} />
        </IconButton>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t('cycle.titre')}</Text>
          {owner === 'partner' && <Text style={styles.subtitle}>{t('cycle.sousTitreLui', { nom: name })}</Text>}
        </View>
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Reanimated.View entering={enterUp(10, 300)} style={styles.hero}>
          <View style={styles.ringBox}>
            <CycleRing
              size={ringSize}
              data={data}
              cycleLength={summary.cycleLength}
              periodLength={summary.periodLength}
              todayDay={info ? info.cycleDay : null}
              now={now}
              todayLine={info ? `${t('cycle.aujourdhuiMin')} · ${lowerFirst(headline)}` : subline}
              onCalendar={toCalendar}
            />
          </View>
          {info && <Text style={styles.ringSub}>{subline}</Text>}
          {canEdit && (
            <View style={styles.actions}>
              <GrainButton
                label={summary.current ? t('cycle.terminees') : t('cycle.ontCommence')}
                icon={summary.current ? undefined : <Droplet size={18} color={fixed.onGrainButton} strokeWidth={1.9} />}
                onPress={() => change(() => (summary.current ? endPeriod(now) : startPeriod(now, 'me')))}
              />
              <GrainButton variant="smoke" label={t('cycle.autreJour')} onPress={() => setSheet(summary.current ? 'end' : 'start')} />
            </View>
          )}
        </Reanimated.View>

        {/* Les deux chiffres de la planche, puis la légende de l'anneau. */}
        <Reanimated.View entering={enterUp(8, 260, 30)} style={styles.topStats}>
          <View style={styles.topStat}>
            <Text style={styles.topStatLabel}>{t('cycle.cycleMoyen')}</Text>
            <Text style={styles.topStatValue}>{t('cycle.nJoursCourt', { n: summary.cycleLength })}</Text>
          </View>
          <View style={styles.topStat}>
            <Text style={styles.topStatLabel}>{t('cycle.legendeRegles')}</Text>
            <Text style={styles.topStatValue}>{t('cycle.nJoursCourt', { n: summary.periodLength })}</Text>
          </View>
        </Reanimated.View>
        <View style={styles.ringLegend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: fixed.cycle.period }]} />
            <Text style={styles.legendText}>{t('cycle.legendeRegles')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: fixed.cycle.ovulation }]} />
            <Text style={styles.legendText}>{t('cycle.fenetreFertile')}</Text>
          </View>
          {(canEdit || data.periods.length > 0) && (
            <Pressable onPress={toCalendar} accessibilityRole="button" style={styles.pinchChip}>
              <Text style={styles.legendText}>{t('cycle.pincerCalendrier')}</Text>
            </Pressable>
          )}
        </View>

        {(summary.current || summary.painToday !== null) && (
          <>
            <Text style={styles.section}>{canEdit ? t('cycle.douleurQuestion') : t('cycle.douleurLui', { nom: name })}</Text>
            <Reanimated.View entering={enterUp(8, 260, 40)} style={styles.list}>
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
            </Reanimated.View>
          </>
        )}

        {(canEdit || (data.meds ?? []).length > 0) && <MedsSection data={data} canEdit={canEdit} now={now} onChange={change} />}

        {(canEdit || data.periods.length > 0) && (
          <>
            <Text style={styles.section} onLayout={(event) => (calendarY.current = event.nativeEvent.layout.y)}>
              {t('cycle.calendrier')}
            </Text>
            <Reanimated.View entering={enterUp(8, 260, 80)} style={[styles.list, styles.calendarBox]}>
              <CycleCalendar data={data} now={now} onDay={onDay} onDayHold={canEdit ? onDayHold : undefined} />
            </Reanimated.View>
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
            <View style={[styles.list, styles.stats]}>
              <View style={styles.stat}>
                <Text style={styles.statNumber}>{summary.cycleLength}</Text>
                <Text style={styles.statLabel}>{t('cycle.statCycle')}</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statNumber}>{summary.periodLength}</Text>
                <Text style={styles.statLabel}>{t('cycle.statRegles')}</Text>
              </View>
            </View>
          </>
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
      </ScrollView>

      {openDay !== null && <DayDetail day={openDay} data={data} canEdit={canEdit} now={now} name={name} onClose={() => setOpenDay(null)} onChange={change} />}
      {sheet === 'start' && <DaySheet title={t('cycle.debutTitre')} initial={now} onClose={() => setSheet(null)} onSave={(day) => change(() => startPeriod(day, 'me'))} />}
      {sheet === 'end' && <DaySheet title={t('cycle.finTitre')} initial={now} onClose={() => setSheet(null)} onSave={(day) => change(() => endPeriod(day))} />}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  headerText: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  subtitle: { fontSize: 12, color: fixed.lilac },
  scroll: { paddingBottom: 40 },
  hero: { marginTop: 6, marginHorizontal: 12, paddingVertical: 22, paddingHorizontal: 20, borderRadius: 28, backgroundColor: colors.surface, gap: 18 },
  ringBox: { alignItems: 'center' },
  ringSub: { textAlign: 'center', fontSize: 13, color: colors.textMuted, marginTop: -6 },
  topStats: { flexDirection: 'row', gap: 10, marginHorizontal: 12, marginTop: 12 },
  topStat: { flex: 1, padding: 16, borderRadius: 20, backgroundColor: colors.surface },
  topStatLabel: { fontSize: 12, color: colors.textMuted },
  topStatValue: { marginTop: 2, fontSize: 22, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  ringLegend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginHorizontal: 20, marginTop: 14 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  pinchChip: { marginLeft: 'auto', paddingHorizontal: 12, height: 28, borderRadius: 14, justifyContent: 'center', backgroundColor: colors.surface },
  cap: { fontSize: 12, fontWeight: '600', color: colors.textMuted, letterSpacing: 0.72, textTransform: 'uppercase' },
  headline: { fontSize: 20, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  subline: { fontSize: 13, lineHeight: 18, color: fixed.mutedLight },
  actions: { gap: 10 },
  ownerLink: { alignSelf: 'center', paddingVertical: 10 },
  ownerLinkText: { fontSize: 13, color: colors.textMuted, textDecorationLine: 'underline' },
  section: { paddingTop: 22, paddingHorizontal: 28, paddingBottom: 8, fontSize: 12, fontWeight: '600', color: colors.textMuted, letterSpacing: 0.72, textTransform: 'uppercase' },
  list: { marginHorizontal: 12, borderRadius: 22, backgroundColor: colors.surface, overflow: 'hidden' },
  calendarBox: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 14 },
  dayBody: { gap: 10, paddingTop: 8, paddingBottom: 8 },
  dayPhase: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  dayNeutral: { backgroundColor: fixed.ringTrack },
  dayLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  medChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 12, marginBottom: 10 },
  medChip: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface, minHeight: 52 },
  medChipLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  medChipSub: { fontSize: 12, color: colors.textMuted },
  medList: {},
  empty: { padding: 16, fontSize: 14, lineHeight: 20, color: colors.textMuted },
  note: { paddingTop: 8, paddingHorizontal: 28, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  pains: { flexDirection: 'row', gap: 6, padding: 8 },
  pain: { flex: 1, alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 12, borderRadius: 16 },
  painSelected: { backgroundColor: colors.signature },
  painLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  painLabelSelected: { color: colors.onSignature },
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
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 8, paddingTop: 8, paddingHorizontal: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 14, height: 14, borderRadius: 7 },
  legendText: { fontSize: 12, color: fixed.mutedLight },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16 },
  rowIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: fixed.thumbFace, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowTitleFlex: { flex: 1, fontSize: 15, color: colors.text },
  rowDate: { fontSize: 13, color: colors.textMuted },
  stepperValue: { minWidth: 56, textAlign: 'center', fontSize: 15, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  stats: { marginTop: 10, flexDirection: 'row', alignItems: 'center', paddingVertical: 16 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statNumber: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, color: colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, color: colors.textMuted },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  footer: { fontSize: 12, lineHeight: 17, color: colors.textMuted, textAlign: 'center', paddingHorizontal: 28, paddingTop: 24 },
  sheetBody: { gap: 16, paddingTop: 12 },
}));
