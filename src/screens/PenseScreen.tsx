import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PressGlow, usePressLight } from '../components/pressLight';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Reanimated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { ArrowLeft } from 'lucide-react-native';

import { setPenseOpen } from '../couple/thumbCall';
import { chat } from '../chat/manager';
import { clearThoughtNotification } from '../chat/notifications';
import { useThoughtStats } from '../couple/thoughts';
import { haptics } from '../haptics';
import { LiquidFill } from '../components/liquid';
import { Lily } from '../components/Lily';
import { IconButton, useInsets } from '../components/ui';
import { t } from '../i18n';
import { DURATION, spring, timing } from '../motion';
import { Contact } from '../storage';
import { createStyles, fixed, useColors } from '../theme';
import { getDisplayName } from '../chat/displayName';
import { PageBackdrop } from '../components/PageBackdrop';
import { Lantern } from '../components/gestures/Lantern';
import { RollingText } from '../components/gestures/RollingText';

// Planche « Pense à toi et pouce contre pouce » : un appui sur le lys envoie une pensée (une vibration
// douce chez l'autre) ; en bas, les deux pouces posés en même temps font vibrer les deux téléphones.
type Props = { contact: Contact; onBack: () => void };

// Les pensées reçues déjà montrées en lanterne aujourd'hui : on ne rejoue que les nouvelles.
let shownTheirs = { day: '', count: 0 };
const MAX_LANTERNS = 3;
const LANTERN_GAP_MS = 300;

const BUTTON = 184;
const RING_COUNT = 3;
const RING_MS = 1400;
const RING_STAGGER = 180;
// Le lys bat une fois, doucement, sans dépasser sa taille de repos au retour.
const BEAT = [1.12, 1, 1.06, 1];
const THUMB_REFRESH_MS = 1200;
// Un pouce qui bouge peut perdre le contact un court instant : il n'est levé qu'après ce délai.
const LIFT_GRACE_MS = 300;
// Un battement (vibration et fleur), au même instant sur les deux téléphones.
const BUZZ_MS = 900;
const KEEP_READY_MS = 30 * 1000;
const HOLD_MS = 800;
const HOLD_R = 96;
const HOLD_CIRCUMFERENCE = 2 * Math.PI * HOLD_R;
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

function Ring({ wave, index }: { wave: number; index: number }) {
  const styles = useStyles();
  const progress = useSharedValue(1);
  useEffect(() => {
    if (!wave) return;
    progress.set(0);
    progress.set(withDelay(index * RING_STAGGER, withTiming(1, { duration: RING_MS, easing: EASE })));
  }, [wave, index, progress]);
  const style = useAnimatedStyle(() => ({ opacity: 0.8 * (1 - progress.get()), transform: [{ scale: 0.95 + 0.95 * progress.get() }] }));
  return <Reanimated.View pointerEvents="none" style={[styles.ring, style]} />;
}

// Un pouce : le cercle se remplit quand il est posé.
// Planche 04 : posé, le pouce émet des ondes toutes les 1,2 s ; le sien reste pâle tant qu'elle n'est
// pas là, net dès qu'elle pose le sien.
function Thumb({ label, down, faintWhenUp = false }: { label: string; down: boolean; faintWhenUp?: boolean }) {
  const styles = useStyles();
  const fill = useSharedValue(down ? 1 : 0);
  const wave = useSharedValue(0);
  useEffect(() => {
    fill.set(withTiming(down ? 1 : 0, { duration: 700, easing: EASE }));
    if (down) {
      wave.set(0);
      wave.set(withRepeat(withTiming(1, { duration: 1200, easing: EASE }), -1, false));
    } else wave.set(withTiming(0, { duration: 200 }));
  }, [down, fill, wave]);
  const waveStyle = useAnimatedStyle(() => ({ opacity: down ? 0.6 * (1 - wave.get()) : 0, transform: [{ scale: 1 + 0.6 * wave.get() }] }));
  const presence = useAnimatedStyle(() => ({ opacity: faintWhenUp ? 0.25 + 0.75 * fill.get() : 1 }));
  const circumference = 2 * Math.PI * 35;
  const props = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - fill.get()) }));
  return (
    <Reanimated.View style={[styles.thumb, presence]}>
      <Reanimated.View pointerEvents="none" style={[styles.thumbWave, waveStyle]} />
      <Svg width={76} height={76} viewBox="0 0 76 76" style={[StyleSheet.absoluteFill, styles.thumbRing]}>
        <Circle cx={38} cy={38} r={35} fill="none" stroke={fixed.thumbTrack} strokeWidth={2.5} />
        <AnimatedCircle cx={38} cy={38} r={35} fill="none" stroke={fixed.lilac} strokeWidth={2.5} strokeDasharray={circumference} strokeLinecap="round" animatedProps={props} />
      </Svg>
      <View style={styles.thumbFace}>
        <Text style={styles.thumbLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Reanimated.View>
  );
}

export function PenseScreen({ contact, onBack }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { top } = useInsets();
  useSyncExternalStore(chat.subscribe, chat.getVersion);
  // Nébula : ouvrir Pense à toi efface ses notifications.
  useEffect(() => clearThoughtNotification(contact.publicKey), [contact.publicKey]);
  const name = getDisplayName(contact.publicKey, contact.name);
  const stats = useThoughtStats();
  const [wave, setWave] = useState(0);
  const [sent, setSent] = useState<false | 'normal' | 'strong'>(false);
  const open = useSharedValue(1);
  const beat = useSharedValue(1);
  const count = stats.mineToday + stats.theirsToday;
  const { height } = useWindowDimensions();
  // Planche 21 : ses nouvelles pensées montent du bas en lanternes, l'une après l'autre ; planche 04 :
  // la mienne part vers le haut.
  const [lanterns, setLanterns] = useState<{ id: number; mode: 'arrive' | 'part'; delay: number }[]>([]);
  useEffect(() => {
    const day = new Date().toDateString();
    const seen = shownTheirs.day === day ? shownTheirs.count : 0;
    const fresh = Math.min(MAX_LANTERNS, Math.max(0, stats.theirsToday - seen));
    shownTheirs = { day, count: stats.theirsToday };
    if (fresh === 0) return;
    const now = Date.now();
    setLanterns((current) => [...current, ...Array.from({ length: fresh }, (_, index) => ({ id: now + index, mode: 'arrive' as const, delay: index * LANTERN_GAP_MS }))]);
  }, [stats.theirsToday]);
  const dropLantern = (id: number) => setLanterns((current) => current.filter((item) => item.id !== id));

  // strong : le lys a été maintenu jusqu'au bout de l'anneau doré, la pensée part « très fort » : trois
  // lanternes s'envolent, les vibrations montent, et l'autre lit « pense très fort à toi ».
  const send = (strong = false) => {
    haptics.success();
    chat.sendThought(contact.publicKey, strong);
    setWave((value) => value + (strong ? 3 : 1));
    setSent(strong ? 'strong' : 'normal');
    const now = Date.now();
    const parting = Array.from({ length: strong ? 3 : 1 }, (_, index) => ({ id: now + index, mode: 'part' as const, delay: index * 160 }));
    setLanterns((current) => [...current.slice(-4), ...parting]);
    beat.set(withSequence(...BEAT.map((value) => withTiming(strong ? 1 + (value - 1) * 1.6 : value, { duration: 220, easing: EASE }))));
    if (strong) [180, 360].forEach((at) => setTimeout(() => haptics.success(), at));
  };
  const sendLatest = useRef(send);
  sendLatest.current = send;
  const lift = useSharedValue(0);
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: beat.get() }, { translateY: lift.get() }] }));

  // Planche 21 : maintenir le lys remplit un anneau doré en 0,8 s, avec une vibration qui monte ; plein,
  // la pensée part. Planche 04 : un lancer vers le haut l'envoie aussi, le lys suit le doigt.
  const hold = useSharedValue(0);
  const lilyLight = usePressLight();
  const holdTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearHold = () => {
    holdTimers.current.forEach(clearTimeout);
    holdTimers.current = [];
  };
  useEffect(() => clearHold, []);
  // Compté ici et non par onLongPress, qui s'annule dès que le doigt bouge de quelques points.
  const heldFully = useRef(false);
  const holdIn = () => {
    hold.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear }));
    heldFully.current = false;
    holdTimers.current = [
      ...[200, 400, 600].map((at) => setTimeout(() => haptics.tick(), at)),
      setTimeout(() => {
        heldFully.current = true;
        sendLatest.current(true);
      }, HOLD_MS),
    ];
  };
  const holdOut = () => {
    clearHold();
    hold.set(withTiming(0, { duration: 200 }));
  };
  const holdArc = useAnimatedProps(() => ({ strokeDashoffset: HOLD_CIRCUMFERENCE * (1 - hold.get()) }));
  const fling = () => sendLatest.current();
  const flingGesture = usePanGesture({
    // Vers le haut seulement, et franchement : un pouce qui bouge un peu ne coupe pas le maintien.
    activeOffsetY: [-32, 10000],
    onUpdate: (event) => {
      'worklet';
      lift.set(Math.min(0, event.translationY) * 0.5);
    },
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && event.velocityY < -700) scheduleOnRN(fling);
    },
    onFinalize: () => {
      'worklet';
      lift.set(spring(0, 'souple'));
    },
  });

  // Pouce contre pouce : le mien est envoyé tant qu'il est posé (rafraîchi), le sien arrive en direct.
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
  useEffect(() => () => {
    if (lifting.current) clearTimeout(lifting.current);
    if (!refresh.current) return;
    clearInterval(refresh.current);
    refresh.current = null;
    chat.sendThumb(contact.publicKey, false);
  }, [contact.publicKey]);
  // Ensemble : les deux téléphones vibrent et la fleur bat au même instant (horloge commune, voir
  // couple/thumbSync.ts), tant que les pouces restent posés.
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!together) return;
    haptics.success();
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      // Un minuteur en avance de quelques millisecondes ne bat pas deux fois : on vise le battement d'après.
      const wait = chat.untilThumbBeat(contact.publicKey, BUZZ_MS);
      timer = setTimeout(() => {
        haptics.action();
        pulse.set(withSequence(withTiming(1.18, { duration: 110 }), withTiming(1, { duration: 130 }), withTiming(1.1, { duration: 110 }), withTiming(1, { duration: 300 })));
        next();
      }, wait < BUZZ_MS / 3 ? wait + BUZZ_MS : wait);
    };
    next();
    return () => {
      clearTimeout(timer);
      pulse.set(withTiming(1, { duration: 200 }));
    };
  }, [together, pulse, contact.publicKey]);
  const link = useSharedValue(0);
  useEffect(() => {
    link.set(timing(together ? 1 : mine ? 0.5 : 0, 500));
  }, [together, mine, link]);
  const linkStyle = useAnimatedStyle(() => ({ width: `${link.get() * 100}%` }));
  const bloom = useSharedValue(0);
  useEffect(() => {
    bloom.set(together ? spring(1, 'souple') : timing(0, DURATION.mascot));
  }, [together, bloom]);
  const bloomStyle = useAnimatedStyle(() => ({ opacity: bloom.get(), transform: [{ scale: (0.6 + 0.4 * bloom.get()) * pulse.get() }] }));

  const thumbText = together ? t('pense.pouceEnsemble') : unreachable ? t('pense.pouceHorsLigne', { nom: name }) : mine ? t('pense.pouceAttente') : t('pense.pouceAide');
  const caption = sent === 'strong' ? t('pense.envoyeeFort', { nom: name }) : sent ? t('pense.envoyee', { nom: name }) : stats.theirsToday > 0 ? t('pense.recues', { nom: name, n: stats.theirsToday }) : t('pense.aujourdhui');

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <PageBackdrop page="pense" />
      <View style={styles.header}>
        <IconButton onPress={onBack} label={t('commun.retour')}>
          <ArrowLeft size={22} color={colors.text} strokeWidth={1.8} />
        </IconButton>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t('pense.titre')}</Text>
          <Text style={styles.subtitle}>{t('pense.sousTitre', { nom: name })}</Text>
        </View>
      </View>

      <View style={styles.center}>
        <View style={styles.stage}>
          {Array.from({ length: RING_COUNT }, (_, index) => (
            <Ring key={index} wave={wave} index={index} />
          ))}
          {lanterns.map((lantern) => (
            <Lantern key={lantern.id} mode={lantern.mode} delay={lantern.delay} from={height * 0.55} onDone={() => dropLantern(lantern.id)} />
          ))}
          <Svg pointerEvents="none" width={HOLD_R * 2 + 8} height={HOLD_R * 2 + 8} style={styles.holdRing}>
            <AnimatedCircle cx={HOLD_R + 4} cy={HOLD_R + 4} r={HOLD_R} fill="none" stroke={fixed.lanternCore} strokeWidth={3} strokeLinecap="round" strokeDasharray={HOLD_CIRCUMFERENCE} animatedProps={holdArc} transform={`rotate(-90 ${HOLD_R + 4} ${HOLD_R + 4})`} />
          </Svg>
          <GestureDetector gesture={flingGesture}>
            <Pressable
              onPress={() => {
                if (!heldFully.current) send();
              }}
              onPressIn={() => {
                holdIn();
                lilyLight.onPressIn();
              }}
              onPressOut={() => {
                holdOut();
                lilyLight.onPressOut();
              }}
              accessibilityRole="button"
              accessibilityLabel={t('pense.envoyer')}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <LiquidFill look="tourbillon" />
              {/* Sous le doigt, une lueur douce s'allume derrière le lys (planche « Interactions »). */}
              <PressGlow light={lilyLight} size={BUTTON * 1.2} color={fixed.lanternCore} strength={0.35} centered={{ width: BUTTON, height: BUTTON }} />
              <Reanimated.View style={beatStyle}>
                <Lily size={104} color={fixed.white} open={open} />
              </Reanimated.View>
            </Pressable>
          </GestureDetector>
        </View>
        <RollingText text={String(count)} style={styles.count} />
        <Text style={styles.caption}>{caption}</Text>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t('pense.pouceTitre')}</Text>
          <Text style={styles.sectionSub}>{t('pense.pouceSous')}</Text>
        </View>
        <View style={styles.thumbs}>
          <View style={styles.track}>
            <Reanimated.View style={[styles.trackFill, linkStyle]} />
          </View>
          <Thumb label={t('pense.toi')} down={mine} />
          <Thumb label={name} down={theirs} faintWhenUp />
          {/* Nébula : une couche qui couvre toute la rangée et centre le lys sur les deux axes (posé en
              « left: 50% » avec une marge, il tombait à côté du milieu de la ligne). */}
          <View pointerEvents="none" style={styles.bloomLayer}>
            <Reanimated.View style={[styles.bloom, bloomStyle]}>
              <Lily size={28} color={fixed.onSignatureSoft} open={open} />
            </Reanimated.View>
          </View>
        </View>
        <Text style={styles.thumbText}>{thumbText}</Text>
        {/* Le pouce posé garde la zone jusqu'à ce qu'il se lève : il peut rouler ou glisser à côté sans la
            lâcher (un bouton ordinaire s'arrêtait dès que le doigt sortait un peu). */}
        <View
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={thumbDown}
          onResponderRelease={thumbUp}
          onResponderTerminate={thumbUp}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t('pense.poser')}
          style={[styles.hold, mine && styles.holdOn]}
        >
          {mine && <LiquidFill look="tourbillon" tone="rose" />}
          <Text style={[styles.holdLabel, mine && styles.holdLabelOn]}>{t('pense.poser')}</Text>
        </View>
      </View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: fixed.lilac,
  },
  center: {
    alignItems: 'center',
    paddingTop: 24,
  },
  stage: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: 100,
    borderWidth: 1.5,
    borderColor: fixed.lilac,
  },
  thumbWave: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    borderColor: fixed.lilac,
  },
  holdRing: {
    position: 'absolute',
  },
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  count: {
    marginTop: 18,
    fontSize: 54,
    fontWeight: '700',
    letterSpacing: -1.6,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  caption: {
    marginTop: 2,
    fontSize: 14,
    color: fixed.mutedLight,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  section: {
    marginTop: 30,
    marginHorizontal: 12,
    padding: 18,
    borderRadius: 24,
    backgroundColor: colors.surface,
    gap: 14,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  sectionTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
  sectionSub: {
    fontSize: 12,
    color: colors.textMuted,
  },
  thumbs: {
    height: 112,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  track: {
    position: 'absolute',
    left: 82,
    right: 82,
    top: 55,
    height: 2,
    borderRadius: 1,
    backgroundColor: fixed.thumbTrack,
    overflow: 'hidden',
  },
  trackFill: {
    height: 2,
    backgroundColor: fixed.lilac,
  },
  thumb: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbRing: {
    transform: [{ rotate: '-90deg' }],
  },
  thumbFace: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: fixed.thumbFace,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  thumbLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: fixed.mutedLight,
  },
  bloomLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bloom: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbText: {
    fontSize: 13,
    lineHeight: 19,
    color: fixed.mutedLight,
    minHeight: 20,
  },
  hold: {
    overflow: 'hidden',
    height: 84,
    borderRadius: 32,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdOn: {
    backgroundColor: colors.signature,
  },
  holdLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.onAccent,
  },
  holdLabelOn: {
    color: fixed.white,
  },
}));
