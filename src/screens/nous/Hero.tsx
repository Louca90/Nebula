import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { daysUntil } from '../../couple/dates';
import type { MoodId } from '../../couple/mood';
import { daysTogether, YEAR_DAYS } from '../../couple/together';
import { haptics } from '../../haptics';
import { dateLocale, t } from '../../i18n';
import { alter, ANGLE, breath, FORCE, horizon, INNER, type Light, onHorizon, OUTER, passing, pulse, ring, sway, sweep, withGift, Y } from '../../light/arcs';
import { Glyph } from '../../light/Glyph';
import { Glide, LIGHT_EASE, Rise } from '../../light/page';
import { fitSize, Idle, PageDots, SunkText, SwapText, tight } from '../../light/parts';
import { rippleLight } from '../../light/store';
import { fixed, motion, textSheet } from '../../theme';

// Le grand signe de l'accueil (planche « Une seule lumière ») : une seule information à la fois, en très grand,
// posée dans la lumière. Toucher le nombre passe à la suivante ; toucher la ligne dessous ouvre sa page.
export type HeroMode = 'date' | 'lies' | 'pensees' | 'humeur';
const GLIDE_MS = 620;
const SUNK = 206;
const SUNK_HEIGHT = 172;

type Info = {
  next: number | null;
  since: number;
  mine: number;
  theirs: number;
  name: string;
  theirMood: MoodId | null;
  myMood: MoodId | null;
};

export const heroModes = (next: number | null): HeroMode[] => (next === null ? ['lies', 'pensees', 'humeur'] : ['date', 'lies', 'pensees', 'humeur']);

// La lumière de chaque information. y : où finit le grand signe, en largeurs d'écran.
export function heroLight(mode: HeroMode, y: number, info: Info, now: number): Light {
  if (mode === 'date') return { arc: horizon(y), idle: breath(), glint: passing(8, 0.75) };
  if (mode === 'lies') {
    // Un anneau qui se ferme le jour de l'anniversaire.
    const { left } = daysTogether(info.since, now);
    const part = 1 - left / YEAR_DAYS;
    return {
      arc: ring(y - 80 / 328, 0.28, 0.12 + 0.82 * part, 1, -90 + part * 180),
      idle: [...pulse(OUTER, 0.35, 6), ...pulse(INNER, 0.25, 6), ...pulse(FORCE, 0.12, 6)],
      glint: sweep(7, 0.12, 0.9, -0.62, 1.3, 0, 0.95),
    };
  }
  if (mode === 'pensees') {
    // L'horizon se partage : violet pour les tiennes, rose pour les siennes.
    const total = info.mine + info.theirs;
    const share = total ? info.mine / total : 0.5;
    const turn = (share - 0.5) * 14;
    return {
      arc: onHorizon(y, -97 + turn, 0.2 + 0.6 * share, 1),
      other: onHorizon(y, -79 + turn, 0.2 + 0.6 * (1 - share), 1),
      idle: [...sway(Y, 0.012, 9), ...sway(8 + Y, 0.012, 9), ...pulse(OUTER, 0.24, 9), ...pulse(8 + OUTER, 0.24, 9), ...withGift(8 + FORCE, 0.7)],
      glint: passing(8, 0.5),
    };
  }
  const arc = alter(horizon(y - 76 / 328), { 3: 0.16, 4: 0.34, 5: 0.34, 6: 0.8, 7: 0.62 });
  const mood = info.theirMood;
  // La couleur et le rythme de son humeur : lent et bleu au calme, plus vif quand ça bat.
  const color = mood === 'amoureuse' ? 'rose' : mood === 'enervee' || mood === 'stressee' ? 'rouge' : mood === 'radieuse' || mood === 'bien' ? 'violet' : 'bleu';
  const beat = mood === 'enervee' || mood === 'stressee' ? 3 : mood === 'amoureuse' || mood === 'radieuse' ? 5 : 7;
  return { arc, color, idle: [...sway(Y, 0.07, 11), ...sway(ANGLE, 9, 15), ...pulse(FORCE, 0.22, beat)] };
}

const two = (value: number) => String(value).padStart(2, '0');

// La date en toutes lettres, puis le temps qui reste, seconde par seconde : l'une puis l'autre.
function DateLine({ at, active }: { at: number; active: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const left = Math.max(0, Math.floor((at - Date.now()) / 1000));
  const counting = left > 0 && tick % 12 >= 5;
  const date = new Date(at);
  const midnight = date.getHours() === 0 && date.getMinutes() === 0;
  const written = new Intl.DateTimeFormat(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long', ...(midnight ? {} : { hour: '2-digit', minute: '2-digit' }) }).format(date);
  const days = Math.floor(left / 86400);
  const rest = { h: Math.floor((left % 86400) / 3600), m: two(Math.floor((left % 3600) / 60)), s: two(left % 60) };
  const text = counting ? (days > 0 ? t('lumiere.compteJours', { j: days, ...rest }) : t('lumiere.compteHeures', rest)) : written[0].toUpperCase() + written.slice(1);
  return <SwapText id={counting ? 'compte' : 'date'} text={text} style={styles.sub} numberOfLines={1} />;
}

type Sign = { text: string; size: number; spacing: number; sunk: boolean };

function signOf(mode: HeroMode, info: Info, now: number, width: number, k: number): Sign {
  const place = width - 40;
  if (mode === 'date' || mode === 'pensees') {
    const days = mode === 'date' && info.next !== null ? daysUntil(info.next, now) : 0;
    const text = mode === 'pensees' ? String(info.mine + info.theirs) : days > 0 ? String(days) : t('lumiere.jourJSigne');
    return { text, size: fitSize(text, SUNK * k, -0.075, place), spacing: -0.075, sunk: true };
  }
  if (mode === 'lies') {
    const text = String(daysTogether(info.since, now).days);
    return { text, size: fitSize(text, 88 * k, -0.06, 150 * k), spacing: -0.06, sunk: false };
  }
  const text = info.theirMood ? t(`humeur.${info.theirMood}`) : '?';
  return { text, size: fitSize(text, 132 * k, -0.06, place), spacing: -0.06, sunk: false };
}

function words(mode: HeroMode, info: Info, now: number): { title: string; sub: string } {
  if (mode === 'date') {
    const days = info.next === null ? 0 : daysUntil(info.next, now);
    return { title: days === 0 ? t('lumiere.jourJ') : t(days === 1 ? 'lumiere.jourAvant' : 'lumiere.joursAvant'), sub: '' };
  }
  if (mode === 'lies') {
    const { days, left } = daysTogether(info.since, now);
    return { title: t(days === 1 ? 'lumiere.jourLie' : 'lumiere.joursLies'), sub: left === 1 ? t('lumiere.anneauUn') : t('lumiere.anneau', { n: left }) };
  }
  if (mode === 'pensees') {
    const total = info.mine + info.theirs;
    return { title: t(total === 1 ? 'lumiere.pensee' : 'lumiere.pensees'), sub: total ? t('lumiere.penseesDe', { moi: info.mine, elle: info.theirs, nom: info.name }) : t('lumiere.penseesZero') };
  }
  return {
    title: info.theirMood ? t('lumiere.humeurDe', { nom: info.name, humeur: t(`humeur.${info.theirMood}`) }) : t('lumiere.humeurRien', { nom: info.name }),
    sub: info.myMood ? t('lumiere.humeurMoi', { humeur: t(`humeur.${info.myMood}`) }) : t('lumiere.humeurToi'),
  };
}

type Props = Info & {
  mode: HeroMode;
  now: number;
  width: number;
  k: number;
  // La page est devant : les secondes défilent.
  active: boolean;
  onNext: () => void;
  onOpen: () => void;
};

export function Hero({ mode, now, width, k, active, onNext, onOpen, ...info }: Props) {
  const sign = signOf(mode, info, now, width, k);
  const { title, sub } = words(mode, info, now);
  const modes = heroModes(info.next);

  // Le nombre ne saute pas : il part de la taille et de la place du précédent.
  const previous = useRef<{ mode: HeroMode; size: number; sunk: boolean } | null>(null);
  const way = useSharedValue(1);
  const from = useSharedValue({ scale: 1, y: 0 });
  useEffect(() => {
    const before = previous.current;
    previous.current = { mode, size: sign.size, sunk: sign.sunk };
    if (!before || before.mode === mode || motion.reduced) return;
    // Un signe enfoncé dans l'horizon a son milieu un peu plus bas que les autres.
    const middle = (sunk: boolean) => (sunk ? 88 * k : 96 * k);
    from.set({ scale: before.size / sign.size, y: middle(before.sunk) - middle(sign.sunk) });
    way.set(0);
    way.set(withTiming(1, { duration: GLIDE_MS, easing: LIGHT_EASE }));
  }, [mode, sign.size, sign.sunk, k, from, way]);
  const travel = useAnimatedStyle(() => {
    const left = 1 - way.get();
    return { transform: [{ translateY: from.get().y * left }, { scale: 1 + (from.get().scale - 1) * left }] };
  });

  // Une pensée vient d'arriver : la lumière rose l'accueille.
  const theirs = useRef(info.theirs);
  useEffect(() => {
    if (info.theirs > theirs.current && mode === 'pensees') rippleLight(0.1, 0.02, 0, 1);
    theirs.current = info.theirs;
  }, [info.theirs, mode]);

  const height = SUNK_HEIGHT * k;
  return (
    <>
      <Glide id="num" i={1}>
        <Pressable
          onPress={() => {
            haptics.select();
            onNext();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('lumiere.changerInfo', { texte: `${sign.text} ${title}` })}
          style={{ height, marginTop: 14 * k }}
        >
          <Reanimated.View style={[styles.sign, { height }, travel]}>
            {sign.sunk ? (
              <Idle kind="sink" on={active}>
                <SunkText text={sign.text} size={sign.size} width={width} height={height} baseline={154 * k - (SUNK * k - sign.size) * 0.2} spacing={sign.spacing} />
              </Idle>
            ) : (
              <SwapText id={sign.text} text={sign.text} style={[styles.plain, { fontSize: sign.size, lineHeight: sign.size * 1.33, ...tight(sign.size, sign.spacing), marginTop: (mode === 'lies' ? 6 : 12) * k }]} numberOfLines={1} />
            )}
          </Reanimated.View>
        </Pressable>
      </Glide>
      <Rise i={2}>
        <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={[styles.line, { marginTop: 24 * k }]}>
          <SwapText text={title} style={styles.title} numberOfLines={1} />
          <View style={styles.subRow}>
            {mode === 'date' && info.next !== null ? <DateLine at={info.next} active={active} /> : <SwapText text={sub} style={styles.sub} numberOfLines={1} />}
            <Glyph name="go" size={15} stroke={2} color={fixed.light.soft} />
          </View>
        </Pressable>
        <PageDots count={modes.length} at={Math.max(0, modes.indexOf(mode))} />
      </Rise>
    </>
  );
}

const styles = textSheet({
  sign: { alignItems: 'center', justifyContent: 'center' },
  plain: { fontWeight: '500', color: fixed.light.ink, fontVariant: ['tabular-nums'], textAlign: 'center' },
  line: { alignSelf: 'center', alignItems: 'center', gap: 3, paddingHorizontal: 10, maxWidth: '100%' },
  title: { fontSize: 20, fontWeight: '600', letterSpacing: -0.3, color: fixed.light.ink, textAlign: 'center' },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%' },
  sub: { flexShrink: 1, fontSize: 15, color: fixed.light.soft, fontVariant: ['tabular-nums'] },
});
