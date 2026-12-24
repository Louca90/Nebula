import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue, withDelay } from 'react-native-reanimated';

import { setBackMode } from '../../../modules/pear-native';
import { MOODS, type MoodId } from '../../couple/mood';
import { WHEEL_RADIUS, wheelCenter, wheelIndex, wheelOffset } from '../../couple/moodWheel';
import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { log } from '../../log';
import { spring, timing } from '../../motion';
import { useBackInterceptor } from '../../navigation/backInterceptors';
import { fixed, textSheet } from '../../theme';
import { MoodIcon } from '../MoodIcon';

const ITEM = 52;
// La zone à toucher, plus large que le rond, sans mordre sur la voisine.
const TOUCH = 68;
const STAGGER_MS = 20;

// Le centre de la roue et le doigt d'où elle sort, dans la page.
type At = { x: number; y: number; fromX: number; fromY: number };

// Appui long sur le bouton d'humeur : la roue sort sous lui. Deux façons de choisir : glisser jusqu'à une
// humeur et lâcher, ou lâcher tout de suite (la roue reste ouverte) et en toucher une. Toucher à côté la ferme.
export function useMoodWheel(root: RefObject<ComponentRef<typeof View> | null>, onPick: (mood: MoodId) => void) {
  const [at, setAt] = useState<At | null>(null);
  const [held, setHeld] = useState(false);
  const [hovered, setHovered] = useState<MoodId | null>(null);
  // Le centre de la roue dans la fenêtre, là où le geste donne la place du doigt.
  const center = useRef<{ x: number; y: number } | null>(null);
  const aimed = useRef<MoodId | null>(null);
  const on = useRef(false);
  const usedAt = useRef(0);
  // Juste après la roue, le doigt levé ne doit rien toucher d'autre (la liste, le vide autour).
  const justUsed = () => Date.now() - usedAt.current < 400;

  const aim = (mood: MoodId | null) => {
    if (mood === aimed.current) return;
    aimed.current = mood;
    setHovered(mood);
    if (mood) haptics.tick();
  };
  // Lâcher le doigt ouvre la roue : ce même lâcher ne doit pas compter comme un appui à côté.
  const dismiss = () => {
    if (!justUsed()) close();
  };
  const close = () => {
    center.current = null;
    aimed.current = null;
    setHovered(null);
    setAt(null);
  };
  const choose = (mood: MoodId) => {
    close();
    onPick(mood);
  };

  const gesture = usePanGesture({
    activateAfterLongPress: 220,
    runOnJS: true,
    onActivate: (event) => {
      haptics.action();
      on.current = true;
      setHeld(true);
      const { absoluteX, absoluteY } = event;
      root.current?.measureInWindow((x, y, width, height) => {
        const fromX = absoluteX - x;
        const fromY = absoluteY - y;
        const middle = wheelCenter(fromX, fromY, width, height);
        center.current = { x: middle.x + x, y: middle.y + y };
        setAt({ ...middle, fromX, fromY });
      });
    },
    onUpdate: (event) => {
      if (!center.current) return;
      const index = wheelIndex(event.absoluteX - center.current.x, event.absoluteY - center.current.y, MOODS.length);
      aim(index === null ? null : MOODS[index]);
    },
    onDeactivate: (event) => {
      if (event.canceled) close();
      else if (aimed.current) choose(aimed.current);
    },
    onFinalize: () => {
      // Un simple appui termine aussi le geste, sans l'avoir commencé : il ne doit pas bloquer le bouton.
      if (!on.current) return;
      on.current = false;
      usedAt.current = Date.now();
      setHeld(false);
    },
  });

  // Roue restée ouverte : le retour d'Android la ferme (sur l'accueil, il quitterait l'app).
  const open = at !== null && !held;
  useBackInterceptor(open, close);
  useEffect(() => {
    if (!open) return;
    setBackMode('default').catch((e) => log.warn('retour', e));
    return () => {
      setBackMode('system').catch((e) => log.warn('retour', e));
    };
  }, [open]);

  return { gesture, at, held, hovered, aim, choose, dismiss, justUsed };
}

type ItemProps = { mood: MoodId; index: number; at: At; hovered: boolean; current: boolean };

// Le dessin seul. Il est déjà à sa place finale : l'animation ne fait que le décaler, le temps de sortir.
function WheelItem({ mood, index, at, hovered, current }: ItemProps) {
  // Sortie du bouton, une humeur après l'autre.
  const out = useSharedValue(0);
  const grow = useSharedValue(1);
  useEffect(() => {
    out.set(withDelay(index * STAGGER_MS, spring(1, 'souple')));
  }, [index, out]);
  useEffect(() => {
    grow.set(spring(hovered ? 1.4 : 1, 'vif'));
  }, [hovered, grow]);
  const { x, y } = wheelOffset(index, MOODS.length);
  const left = at.x + x;
  const top = at.y + y;
  const fromX = at.fromX - left;
  const fromY = at.fromY - top;
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, out.get() * 1.5),
    transform: [{ translateX: fromX * (1 - out.get()) }, { translateY: fromY * (1 - out.get()) }, { scale: grow.get() * (0.4 + 0.6 * Math.min(1, out.get())) }],
  }));
  return (
    <Reanimated.View pointerEvents="none" style={[styles.item, { left: left - ITEM / 2, top: top - ITEM / 2 }, hovered && styles.itemOn, style]}>
      <MoodIcon mood={mood} size={22} color={hovered ? fixed.black : current ? fixed.lilac : fixed.light.ink} />
    </Reanimated.View>
  );
}

type WheelProps = Pick<ReturnType<typeof useMoodWheel>, 'held' | 'hovered' | 'aim' | 'choose' | 'dismiss'> & { at: At; current: MoodId | null };

// Tant que le doigt tient, la roue ne capte rien : c'est le geste du bouton qui la pilote.
export function MoodWheel({ at, held, hovered, current, aim, choose, dismiss }: WheelProps) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(timing(1, 160));
  }, [shown]);
  const veil = useAnimatedStyle(() => ({ opacity: shown.get() }));
  // Le disque sort du bouton avec les humeurs.
  const out = useSharedValue(0);
  useEffect(() => {
    out.set(spring(1, 'souple'));
  }, [out]);
  const fromX = at.fromX - at.x;
  const fromY = at.fromY - at.y;
  const plate = useAnimatedStyle(() => ({
    opacity: Math.min(1, out.get() * 2),
    transform: [{ translateX: fromX * (1 - out.get()) }, { translateY: fromY * (1 - out.get()) }, { scale: 0.2 + 0.8 * out.get() }],
  }));
  return (
    <View pointerEvents={held ? 'none' : 'auto'} style={StyleSheet.absoluteFill}>
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil, veil]} />
      <Reanimated.View pointerEvents="none" style={[styles.plate, { left: at.x - PLATE / 2, top: at.y - PLATE / 2 }, plate]} />
      <View pointerEvents="none" style={[styles.labelWrap, { left: at.x - LABEL / 2, top: at.y - 20 }]}>
        <Text style={[styles.label, !hovered && styles.hint]} numberOfLines={1}>
          {t(hovered ? `humeur.${hovered}` : 'humeur.choisir')}
        </Text>
      </View>
      {MOODS.map((mood, index) => (
        <WheelItem key={mood} mood={mood} index={index} at={at} hovered={hovered === mood} current={current === mood} />
      ))}
      {/* Les zones à toucher ne bougent pas : une zone animée peut être mal située par Android. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityRole="button" accessibilityLabel={t('commun.fermer')} />
      {MOODS.map((mood, index) => {
        const { x, y } = wheelOffset(index, MOODS.length);
        return (
          <Pressable
            key={mood}
            onPressIn={() => aim(mood)}
            onPressOut={() => aim(null)}
            onPress={() => choose(mood)}
            accessibilityRole="radio"
            accessibilityState={{ checked: current === mood }}
            accessibilityLabel={t(`humeur.${mood}`)}
            style={[styles.touch, { left: at.x + x - TOUCH / 2, top: at.y + y - TOUCH / 2 }]}
          />
        );
      })}
    </View>
  );
}

// Le disque sombre derrière la roue, et la place libre au milieu.
const PLATE = 2 * (WHEEL_RADIUS + ITEM / 2 + 12);
const LABEL = 2 * (WHEEL_RADIUS - ITEM / 2) - 8;

const styles = textSheet({
  veil: { backgroundColor: fixed.scrim },
  plate: { position: 'absolute', width: PLATE, height: PLATE, borderRadius: PLATE / 2, backgroundColor: fixed.light.surface },
  item: { position: 'absolute', width: ITEM, height: ITEM, borderRadius: ITEM / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.light.raised },
  itemOn: { backgroundColor: fixed.lilac },
  touch: { position: 'absolute', width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2 },
  labelWrap: { position: 'absolute', width: LABEL, height: 40, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 18, fontWeight: '600', textAlign: 'center', color: fixed.white },
  hint: { fontSize: 15, fontWeight: '500', color: fixed.light.label },
});
