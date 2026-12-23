import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

import { authenticate } from '../../modules/pear-native';
import { formatTime } from '../screens/chat/format';
import { usePageBackdrop } from '../couple/backdrop';
import { haptics } from '../haptics';
import { dateLocale, t } from '../i18n';
import { LENGTH, orbit, ring, running, sway, type Light } from '../light/arcs';
import { LightView } from '../light/LightView';
import { LivingLily } from '../light/LivingLily';
import { LIGHT_EASE, useUnits } from '../light/page';
import { Idle, SwapText, useSeconds } from '../light/parts';
import { createStyles } from '../theme';
import { CoverBackdrop } from './PageBackdrop';

// Planche « Une seule lumière », Verrou : l'heure, et un arc de lumière qui tourne autour du lys. On maintient
// n'importe où : l'arc se referme, l'empreinte est demandée, puis l'anneau s'ouvre sur l'app. La demande
// d'Android se lance aussi toute seule à l'arrivée.
// waiting : on ne sait pas encore si le verrou est activé ; l'écran couvre l'app sans rien demander.
const HOLD_MS = 1300;
const HOLD_STEP_MS = 50;
const OPEN_MS = 640;
type State = 'idle' | 'ask' | 'ok' | 'bad';

export function LockScreen({ onUnlock, waiting = false }: { onUnlock: () => void; waiting?: boolean }) {
  const styles = useStyles();
  const { tall, k } = useUnits();
  const background = usePageBackdrop('verrouillage');
  const asking = useRef(false);
  const [state, setState] = useState<State>('idle');
  // 0 : l'arc au repos ; 1 : l'anneau est fermé.
  const [closed, setClosed] = useState(0);
  const holding = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const shake = useSharedValue(0);
  const cover = useSharedValue(1);
  const now = useSeconds(!waiting);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    setState('ask');
    try {
      // Sans verrou d'écran sur le téléphone, rien ne peut être demandé : l'app s'ouvre.
      const result = await authenticate(t('reglages.verrouTitre'));
      if (result !== 'cancelled') {
        haptics.success();
        setState('ok');
        cover.set(withDelay(OPEN_MS - 260, withTiming(0, { duration: 260 })));
        setTimeout(onUnlock, OPEN_MS);
      } else {
        haptics.error();
        setState('bad');
        setClosed(0);
        // Non de la tête : tremblement amorti.
        shake.set(withSequence(...[-14, 12, -8, 5, 0].map((x) => withTiming(x, { duration: 80, easing: LIGHT_EASE }))));
        setTimeout(() => setState((current) => (current === 'bad' ? 'idle' : current)), 1200);
      }
    } finally {
      asking.current = false;
    }
  }, [onUnlock, shake, cover]);

  useEffect(() => {
    if (!waiting) ask();
  }, [ask, waiting]);
  useEffect(() => () => clearInterval(holding.current), []);

  const press = () => {
    if (state !== 'idle') return;
    const start = Date.now();
    clearInterval(holding.current);
    holding.current = setInterval(() => {
      const level = Math.min(1, (Date.now() - start) / HOLD_MS);
      setClosed(level);
      if (level < 1) return;
      clearInterval(holding.current);
      haptics.success();
      ask();
    }, HOLD_STEP_MS);
  };
  const release = () => {
    clearInterval(holding.current);
    if (!asking.current) setClosed(0);
  };

  const center = tall * 0.477;
  const light = useMemo<Light>(() => {
    const color = state === 'bad' ? 'rouge' : 'violet';
    if (state === 'ok') return { arc: ring(center, 0.9, 3, 0), color, speed: 0.1 };
    return {
      arc: ring(center, 0.33, 0.34 + 1.21 * closed, 0.95 + 0.1 * closed),
      color,
      idle: [...orbit(0, 22, 0.5, center), ...sway(LENGTH, closed > 0 ? 0 : 0.07, 6)],
      glint: closed > 0 ? [] : running(0.12, 0.5, -0.1, 0),
      speed: closed > 0 ? 0.4 : 0.085,
    };
  }, [center, closed, state]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.get() }));

  // En attente, l'écran couvre l'app d'un fond plein (rien ne doit transparaître).
  if (waiting) return <View style={[StyleSheet.absoluteFill, styles.root]} />;
  const [hours, minutes] = formatTime(now).split(':');
  const date = new Date(now).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const hint = state === 'ok' ? t('lumiere.ouvert') : state === 'bad' ? t('verrou.echec') : t('lumiere.maintiensOuvrir');
  return (
    <Reanimated.View style={[StyleSheet.absoluteFill, styles.root, coverStyle]}>
      {background === 'light' ? <LightView light={light} /> : <CoverBackdrop kind={background} />}
      <View style={[styles.clock, { top: 90 * k }]}>
        <View style={styles.time} accessible accessibilityLabel={`${hours}:${minutes}`}>
          <Text style={[styles.digits, { fontSize: 84 * k, lineHeight: 88 * k }]}>{hours}</Text>
          {!!minutes && (
            <>
              <Idle kind="colon">
                <Text style={[styles.digits, { fontSize: 84 * k, lineHeight: 88 * k }]}>:</Text>
              </Idle>
              <Text style={[styles.digits, { fontSize: 84 * k, lineHeight: 88 * k }]}>{minutes}</Text>
            </>
          )}
        </View>
        <Text style={styles.date}>{date}</Text>
      </View>
      <Reanimated.View style={[styles.lily, { top: center * k * 328 - 47 * k }, shakeStyle]}>
        <LivingLily size={98 * k} />
      </Reanimated.View>
      <View style={styles.hint}>
        <Idle kind="breathe" on={state === 'idle'}>
          <SwapText text={hint} style={styles.hintText} />
        </Idle>
      </View>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPressIn={press}
        onPressOut={release}
        accessibilityRole="button"
        accessibilityLabel={t('reglages.deverrouiller')}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={ask}
      />
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  root: { zIndex: 100, elevation: 100, backgroundColor: colors.background },
  clock: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  time: { flexDirection: 'row' },
  digits: { fontWeight: '500', letterSpacing: -4, fontVariant: ['tabular-nums'], color: colors.text },
  date: { marginTop: 4, fontSize: 16, color: colors.textMuted },
  lily: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  hint: { position: 'absolute', left: 20, right: 20, bottom: 72, alignItems: 'center' },
  hintText: { fontSize: 16, textAlign: 'center', color: colors.textMuted },
}));
