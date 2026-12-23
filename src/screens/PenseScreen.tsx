import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { getDisplayName } from '../chat/displayName';
import { chat } from '../chat/manager';
import { clearThoughtNotification } from '../chat/notifications';
import { PageBackdrop } from '../components/PageBackdrop';
import { useInsets } from '../components/ui';
import { setPenseOpen } from '../couple/thumbCall';
import { useThoughtStats } from '../couple/thoughts';
import { haptics } from '../haptics';
import { t } from '../i18n';
import { byEnergy, FORCE, HERS, INNER, LENGTH, OUTER, ring, rise, withEnergy, withGift, Y, type Arc, type Light } from '../light/arcs';
import { LivingLily } from '../light/LivingLily';
import { Rise, useUnits } from '../light/page';
import { Idle, RollNumber, Round, SwapText } from '../light/parts';
import { jumpLight, rippleLight } from '../light/store';
import { Contact } from '../storage';
import { fixed, motion, textSheet } from '../theme';

// Planche « Une seule lumière » : deux lueurs face à face, la mienne en bas, la sienne en haut. Un appui sur le
// lys lance un anneau qui monte jusqu'à elle ; enchaînés, les appuis ouvrent le lys et font grandir sa lumière ;
// maintenu, la pensée part très fort. En bas, pouce contre pouce : les deux lueurs se referment en un anneau.
type Props = { contact: Contact; onBack: () => void };

// Les pensées reçues déjà montrées aujourd'hui : on ne rejoue que les nouvelles.
let shownTheirs = { day: '', count: 0 };

const THUMB_REFRESH_MS = 1200;
// Un pouce qui bouge peut perdre le contact un court instant : il n'est levé qu'après ce délai.
const LIFT_GRACE_MS = 300;
// Un battement (vibration et fleur), au même instant sur les deux téléphones.
const BUZZ_MS = 900;
const KEEP_READY_MS = 30 * 1000;
const HOLD_MS = 1000;
const ARC_R = 96;
const ARC_LENGTH = 2 * Math.PI * ARC_R;
const SOFT = Easing.inOut(Easing.ease);
const L = fixed.light;
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

const REST_HERS: Arc = [0.5, 0.02, -90, -0.5, 0.05, 0.3, 0.5, 0.85];
const GONE_HERS: Arc = [0.5, -0.4, -90, -0.5, 0.05, 0.3, 0.5, 0];
// Toutes les 7 s, ma lueur monte un peu vers elle, puis la sienne descend vers moi. Les pensées enchaînées
// s'ajoutent : la mienne s'élève en s'usant, la sienne se gonfle à chaque anneau qui arrive.
const REST_IDLE = [
  ...rise(Y, -0.17, 7, 0, 3),
  ...rise(FORCE, 0.25, 7, 0, 3),
  ...rise(HERS + Y, 0.17, 7, 2, 5.4),
  ...rise(HERS + FORCE, 0.25, 7, 2, 5.4),
  ...withEnergy(Y, 0.3),
  ...byEnergy(FORCE, -0.55),
  ...withGift(HERS + Y, -0.02),
  ...withGift(HERS + OUTER, 0.1),
  ...withGift(HERS + INNER, 0.14),
  ...withGift(HERS + LENGTH, 0.2),
  ...withGift(HERS + FORCE, 0.3),
];

// Où en est la lumière : au repos, une pensée très forte qui monte puis arrive, une pensée reçue.
type Scene = 'rest' | 'after' | 'up' | 'there' | 'hers' | 'hersFades';

export function PenseScreen({ contact, onBack }: Props) {
  const { top, bottom } = useInsets();
  const { tall, k, height } = useUnits();
  useSyncExternalStore(chat.subscribe, chat.getVersion);
  // Nébula : ouvrir Pense à toi efface ses notifications.
  useEffect(() => clearThoughtNotification(contact.publicKey), [contact.publicKey]);
  const name = getDisplayName(contact.publicKey, contact.name);
  const stats = useThoughtStats();
  // Le centre du lys, en largeurs d'écran (planche : 255 sur 692 de haut).
  const cy = (255 / 692) * tall;
  const restMine = useMemo<Arc>(() => [0.5, tall - 0.09, 90, -0.5, 0.05, 0.3, 0.5, 0.85], [tall]);

  const [scene, setScene] = useState<Scene>('rest');
  const [message, setMessage] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const taps = useRef({ n: 0, last: 0 });
  // Chaque geste annule la suite prévue par le précédent.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((ms: number, action: () => void) => {
    timers.current.push(setTimeout(action, ms));
  }, []);
  const clearLater = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => clearLater, [clearLater]);

  const energy = useSharedValue(0);
  const hit = useSharedValue(0);
  const beat = useSharedValue(1);
  useEffect(() => {
    energy.set(withTiming(run ? 1 - Math.exp(-run / 8) : 0, { duration: run ? 600 : 2200, easing: Easing.out(Easing.exp) }));
  }, [run, energy]);

  // Un appui simple. Dès le deuxième, le compteur prend la place du texte ; quand on s'arrête, une dernière
  // grande vague emporte le tout.
  const tap = () => {
    const now = Date.now();
    const gap = Math.min(1, (now - taps.current.last) / 1000);
    const n = taps.current.n + 1;
    taps.current = { n, last: now };
    clearLater();
    haptics.action();
    chat.sendThought(contact.publicKey);
    setScene('rest');
    const ten = n % 10 === 0;
    rippleLight(ten ? 1.7 : 1.45, ten ? 0.06 : 0.018 + 0.03 * gap, ten ? 1.5 : 0.75 + 0.4 * gap, ten ? 0.7 : 0.22 + 0.3 * gap);
    hit.set(withSequence(withTiming(1, { duration: 70 }), withTiming(0, { duration: 260 })));
    if (n === 1) setMessage(t('lumiere.envoyeeA', { nom: name }));
    setRun(n);
    later(850, () => {
      if (n > 4) rippleLight(2.4, 0.1, 1, 0.9);
      later(n > 1 ? 700 : 300, () => {
        taps.current.n = 0;
        setRun(0);
        if (n > 1) setMessage(t('lumiere.penseesEnvoyees', { n }));
        later(n > 1 ? 2200 : 700, () => setMessage(null));
      });
    });
  };

  // Maintenu jusqu'au bout : un grand anneau s'ouvre du lys, monte, et sa lumière à elle se gonfle.
  const strong = () => {
    clearLater();
    taps.current.n = 0;
    setRun(0);
    haptics.success();
    [180, 360].forEach((at) => later(at, () => haptics.success()));
    chat.sendThought(contact.publicKey, true);
    setMessage(t('lumiere.forteEnvoyee'));
    beat.set(withSequence(withTiming(1.12, { duration: 450, easing: SOFT }), withTiming(1, { duration: 450, easing: SOFT })));
    jumpLight(ring(cy, 0.34, 3, 1.5));
    setScene('up');
    later(900, () => {
      setScene('there');
      later(1100, () => {
        jumpLight([0.5, tall + 0.4, 90, -0.5, 0.05, 0.3, 0.5, 0]);
        setScene('after');
        later(900, () => setMessage(null));
      });
    });
  };

  // --- Le doigt sur le lys ---
  const arc = useSharedValue(0);
  const holding = useRef<ReturnType<typeof setTimeout>[] | null>(null);
  const letGo = () => {
    holding.current?.forEach(clearTimeout);
    holding.current = null;
    cancelAnimation(arc);
    arc.set(0);
  };
  const press = () => {
    // Un deuxième doigt se pose avant que le premier se lève : le premier compte, on repart.
    if (holding.current) {
      letGo();
      tap();
    }
    arc.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear }));
    holding.current = [
      ...[350, 600, 850].map((at) => setTimeout(() => haptics.tick(), at)),
      setTimeout(() => {
        letGo();
        strong();
      }, HOLD_MS),
    ];
  };
  const release = () => {
    if (!holding.current) return;
    letGo();
    tap();
  };
  useEffect(() => () => holding.current?.forEach(clearTimeout), []);
  const arcProps = useAnimatedProps(() => ({ strokeDashoffset: ARC_LENGTH * (1 - Math.max(0, (arc.get() - 0.2) / 0.8)), strokeOpacity: arc.get() > 0.2 ? 1 : 0 }));

  // --- Pouce contre pouce : le mien est envoyé tant qu'il est posé (rafraîchi), le sien arrive en direct. ---
  const [mine, setMine] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const theirs = chat.isThumbDown(contact.publicKey);
  const together = mine && theirs;
  const refresh = useRef<ReturnType<typeof setInterval> | null>(null);
  const lifting = useRef<ReturnType<typeof setTimeout> | null>(null);
  // À chaque rafraîchissement, on sait si l'autre est joignable : le texte suit dès qu'il arrive ou repart.
  const tell = () => setUnreachable(!chat.sendThumb(contact.publicKey, true));
  const thumbDown = () => {
    // Le contact s'est perdu un instant (le pouce a roulé) : rien n'a changé, on continue.
    if (lifting.current) {
      clearTimeout(lifting.current);
      lifting.current = null;
      return;
    }
    if (refresh.current) return;
    setMine(true);
    haptics.select();
    tell();
    // L'autre est prévenu par une notification, même app fermée (une fois par minute au plus).
    chat.callThumb(contact.publicKey);
    refresh.current = setInterval(tell, THUMB_REFRESH_MS);
  };
  const thumbUp = () => {
    if (!refresh.current || lifting.current) return;
    lifting.current = setTimeout(() => {
      lifting.current = null;
      if (refresh.current) clearInterval(refresh.current);
      refresh.current = null;
      setMine(false);
      setUnreachable(false);
      chat.sendThumb(contact.publicKey, false);
    }, LIFT_GRACE_MS);
  };
  // Écran ouvert : un appel du pouce reçu ici ne fait pas de notification (il arrive en direct).
  useEffect(() => {
    setPenseOpen(true);
    return () => setPenseOpen(false);
  }, []);
  // La connexion directe s'ouvre avec l'écran et reste ouverte tant qu'il est là.
  useEffect(() => {
    chat.keepThumbReady(contact.publicKey);
    const timer = setInterval(() => chat.keepThumbReady(contact.publicKey), KEEP_READY_MS);
    return () => clearInterval(timer);
  }, [contact.publicKey]);
  useEffect(
    () => () => {
      if (lifting.current) clearTimeout(lifting.current);
      if (!refresh.current) return;
      clearInterval(refresh.current);
      refresh.current = null;
      chat.sendThumb(contact.publicKey, false);
    },
    [contact.publicKey],
  );
  // Ensemble : les deux téléphones vibrent et la fleur bat au même instant (horloge commune, voir
  // couple/thumbSync.ts), tant que les pouces restent posés.
  useEffect(() => {
    if (!together) return;
    haptics.success();
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      // Un minuteur en avance de quelques millisecondes ne bat pas deux fois : on vise le battement d'après.
      const wait = chat.untilThumbBeat(contact.publicKey, BUZZ_MS);
      timer = setTimeout(() => {
        haptics.action();
        beat.set(withSequence(withTiming(1.07, { duration: 150, easing: SOFT }), withTiming(1.03, { duration: 170, easing: SOFT }), withTiming(1, { duration: 170, easing: SOFT })));
        next();
      }, wait < BUZZ_MS / 3 ? wait + BUZZ_MS : wait);
    };
    next();
    return () => {
      clearTimeout(timer);
      beat.set(withTiming(1, { duration: 200 }));
    };
  }, [together, beat, contact.publicKey]);
  const thumbs = mine || theirs;

  // --- Une pensée reçue : sa lumière descend entourer le lys, puis s'éteint et reprend sa place. ---
  const quiet = useRef(true);
  quiet.current = !thumbs && !holding.current && taps.current.n === 0;
  useEffect(() => {
    const day = new Date().toDateString();
    const seen = shownTheirs.day === day ? shownTheirs.count : 0;
    shownTheirs = { day, count: stats.theirsToday };
    if (stats.theirsToday <= seen) return;
    if (!quiet.current) {
      rippleLight(0.1, 0.02, 0, 1);
      return;
    }
    clearLater();
    later(500, () => {
      if (!quiet.current) return;
      setMessage(t('lumiere.penseAToi', { nom: name }));
      setScene('hers');
      later(1300, () => setScene('hersFades'));
      later(2300, () => {
        jumpLight(null, GONE_HERS);
        setScene('after');
        setMessage(null);
      });
    });
  }, [stats.theirsToday, name, clearLater, later]);

  // --- La lumière ---
  const push = run ? 1 - Math.exp(-run / 8) : 0;
  const light = useMemo<Light>(() => {
    if (thumbs) {
      const length = together ? 0.86 : 0.62;
      return { arc: mine ? ring(cy, 0.33, length, 1, 90) : restMine, other: theirs ? ring(cy, 0.33, length, 1, -90) : REST_HERS, speed: mine ? 0.06 : 0.05 };
    }
    if (scene === 'up') return { arc: [0.5, 0.06, -90, -0.4, 0.08, 0.12, 0.8, 1.3], other: REST_HERS, speed: 0.07 };
    if (scene === 'there') return { arc: [0.5, 0.02, -90, -0.4, 0.08, 0.12, 0.8, 0], other: [0.5, 0.24, -90, -0.5, 0.08, 0.42, 0.75, 1.8], speed: 0.07 };
    if (scene === 'hers') return { arc: restMine, other: ring(cy, 0.29, 3, 1, -90), speed: 0.07 };
    if (scene === 'hersFades') return { arc: restMine, other: ring(cy, 0.2, 3, 0, -90), speed: 0.07 };
    return { arc: restMine, other: REST_HERS, idle: REST_IDLE, energy: push, center: [0.5, cy], speed: scene === 'after' ? 0.06 : 0.09 };
  }, [thumbs, together, mine, theirs, scene, push, cy, restMine]);

  const lily = useAnimatedStyle(() => ({ transform: [{ scale: beat.get() * (1 + 0.07 * energy.get() + 0.05 * hit.get()) }] }));
  const spamming = run > 1 && !thumbs;
  const swap = useSharedValue(0);
  useEffect(() => {
    // Le compteur arrive après le texte, et le texte revient après le compteur.
    swap.set(spamming ? withTiming(1, { duration: 280 }) : withDelay(60, withTiming(0, { duration: 440 })));
  }, [spamming, swap]);
  const counterStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, swap.get() * 2 - 1), transform: [{ scale: 0.72 + 0.28 * energy.get() }] }));
  const infoStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - swap.get() * 2) }));

  const title = together
    ? t('lumiere.vibrezEnsemble')
    : mine
      ? t('lumiere.attentePouce')
      : theirs
        ? t('lumiere.aPosePouce', { nom: name })
        : (message ?? t('lumiere.toucheLys'));
  const hint = mine && !theirs && unreachable ? t('pense.pouceHorsLigne', { nom: name }) : t('lumiere.maintiensForte');
  const counts = `${t(stats.mineToday > 1 ? 'lumiere.envoyeesN' : 'lumiere.envoyeeN', { n: stats.mineToday })}, ${t(stats.theirsToday > 1 ? 'lumiere.recuesN' : 'lumiere.recueN', { n: stats.theirsToday })}`;
  const thumbLabel = together ? t('lumiere.restezPoses') : mine ? t('lumiere.neLachePas') : theirs ? t('lumiere.poseLeTien') : t('lumiere.poseTonPouce');
  const stage = 206 * k;
  const textTop = (372 / 692) * height;

  return (
    <View style={styles.screen}>
      <PageBackdrop page="pense" light={light} />

      <View
        onTouchStart={press}
        onTouchEnd={release}
        onTouchCancel={letGo}
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('pense.envoyer')}
        accessibilityActions={[{ name: 'activate' }, { name: 'longpress' }]}
        onAccessibilityAction={(event) => (event.nativeEvent.actionName === 'longpress' ? strong() : tap())}
        style={[styles.stage, { height: stage, top: (255 / 692) * height - stage / 2 }]}
      >
        <Svg pointerEvents="none" width={stage} height={stage} viewBox="0 0 200 200" style={styles.arc}>
          <AnimatedCircle cx={100} cy={100} r={ARC_R} fill="none" stroke={L.pale} strokeWidth={2.4} strokeDasharray={ARC_LENGTH} animatedProps={arcProps} transform="rotate(-90 100 100)" />
        </Svg>
        <Reanimated.View style={lily}>
          <LivingLily size={116 * k} energy={energy} />
        </Reanimated.View>
      </View>

      <Reanimated.View pointerEvents="none" style={[styles.block, { top: textTop }, counterStyle]}>
        <RollNumber value={Math.max(1, run)} size={92 * k} />
        <Text style={styles.small}>{t('lumiere.penseesPour', { nom: name })}</Text>
      </Reanimated.View>
      <Rise i={2} pointerEvents="none" style={[styles.block, { top: textTop }]}>
        <Reanimated.View accessibilityLiveRegion="polite" style={[styles.info, infoStyle]}>
          <SwapText text={title} style={styles.title} />
          <Text style={[styles.small, styles.hint]}>{hint}</Text>
          <Text style={styles.counts}>{counts}</Text>
        </Reanimated.View>
      </Rise>

      {/* Le pouce posé garde la zone jusqu'à ce qu'il se lève : il peut rouler ou glisser à côté sans la
          lâcher (un bouton ordinaire s'arrêtait dès que le doigt sortait un peu). */}
      <Rise i={3} style={[styles.thumbZone, { height: 190 * k + bottom, paddingBottom: bottom }]}>
        <View
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={thumbDown}
          onResponderRelease={thumbUp}
          onResponderTerminate={thumbUp}
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${t('pense.pouceTitre')}, ${t('pense.poser')}`}
          style={styles.thumbTouch}
        >
          <Reanimated.View style={[styles.thumb, { backgroundColor: mine ? L.pale : L.thumb, transform: [{ scale: mine ? 0.95 : 1 }] }, thumbChange]}>
            <ThumbGlyph color={mine ? L.onPale : L.ink} />
          </Reanimated.View>
          <SwapText text={thumbLabel} style={styles.thumbLabel} />
        </View>
      </Rise>

      <Rise style={[styles.header, { top: top + 8 }]}>
        <Round icon="back" label={t('commun.retour')} size={44} onPress={onBack} />
      </Rise>
    </View>
  );
}

const thumbChange = { transitionProperty: ['backgroundColor', 'transform'] as ('backgroundColor' | 'transform')[], transitionDuration: '350ms' as const };

// L'empreinte : trois arcs qui s'éclairent l'un après l'autre.
const RIDGES = [
  'M4.5 9a8 8 0 0 1 15 0',
  'M6.5 16.5c.4-1.5.5-3 .5-5a5 5 0 0 1 10 0c0 2 0 3.5-.3 5',
  'M9 19.5c.7-2 1-4.5 1-8a2 2 0 0 1 4 0c0 3.5-.2 6-1 8.5',
];
function ThumbGlyph({ color }: { color: string }): ReactNode {
  return (
    <View style={styles.glyph}>
      {RIDGES.map((d, index) => (
        <Idle key={index} kind="ridge" delay={index * 0.4} on={!motion.reduced} style={StyleSheet.absoluteFill}>
          <Svg width={46} height={46} viewBox="0 0 24 24">
            <Path d={d} fill="none" stroke={color} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Idle>
      ))}
    </View>
  );
}

const styles = textSheet({
  screen: { flex: 1 },
  header: { position: 'absolute', left: 16, right: 16, flexDirection: 'row' },
  stage: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  arc: { position: 'absolute', alignSelf: 'center' },
  block: { position: 'absolute', left: 16, right: 16, alignItems: 'center', gap: 14, transformOrigin: 'top' },
  info: { alignItems: 'center' },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3, color: L.ink, textAlign: 'center' },
  small: { fontSize: 15, lineHeight: 21, color: L.soft, textAlign: 'center' },
  hint: { marginTop: 3, paddingHorizontal: 16 },
  counts: { marginTop: 10, fontSize: 14, lineHeight: 19, color: L.soft, textAlign: 'center', fontVariant: ['tabular-nums'] },
  thumbZone: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  thumbTouch: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  thumb: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  thumbLabel: { fontSize: 16, fontWeight: '600', color: L.ink },
  glyph: { width: 46, height: 46 },
});
