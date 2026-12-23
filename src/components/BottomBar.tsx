import { useEffect, useRef, useState, type RefObject } from 'react';
import { findNodeHandle, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Reanimated, { useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { haptics } from '../haptics';
import { LIGHT_EASE } from '../light/page';
import { createStyles, fixed, motion, spacing, useColors } from '../theme';
import { useNavigationBarHeight } from './ui';
import { t } from '../i18n';
import { DURATION, spring, timing } from '../motion';
import { Lily } from './Lily';
import { emitTabReselect } from '../navigation/tabReselect';
import { NebulaBlurView } from '../../modules/pear-native/blur';

export type Tab = 'home' | 'distance' | 'profile';

// Planche « Nébula · onglets » : Nous (le lys), Distance, Profil. Emplacements de 64 × 52 séparés de 4 points,
// une pastille qui glisse sous l'onglet choisi, et la pilule floutée en direct comme One UI.
const SLOT_WIDTH = 64;
const SLOT_HEIGHT = 52;
const SLOT_GAP = 4;
const BAR_PADDING = 6;
const ICON_SIZE = 24;
const LILY_SIZE = 26;
const SLIDE_MS = 300;
const LEAD_MS = 160;
const SLIDE_STEP = SLOT_WIDTH + SLOT_GAP;
// L'icône choisie gonfle un instant (planche 18).
const POP_SCALE = 1.12;
// Le verre de la planche : backdrop-filter: blur(60px) saturate(180%), voile rgba(28, 22, 40, .38), filet
// intérieur de 1 px blanc à 8 %, ombre 0 10 30 noire à 35 %. Flou natif en direct (NebulaBlurView) :
// expo-blur liait la force du flou à un voile gris et restait parfois coupé (transparent puis gris).
const BLUR_SIGMA = 60;
const BLUR_SATURATION = 1.8;
const EDGE_WIDTH = 1;
const BAR_RADIUS = 40;
// La cible du flou peut être montée un peu après la barre : on la cherche quelques images, pas plus.
const FIND_TARGET_FRAMES = 120;
// Une page s'ouvre par-dessus : la barre descend hors de l'écran, puis revient.
const HIDE_MS = 450;
const HIDDEN_SHIFT = 90;

const AnimatedG = Reanimated.createAnimatedComponent(G);
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const AnimatedPath = Reanimated.createAnimatedComponent(Path);

type BlurTarget = RefObject<unknown>;

// La place que les écrans laissent libre sous leur contenu, pour que la barre flottante ne le cache pas.
export function useBottomBarSpace() {
  return SLOT_HEIGHT + BAR_PADDING * 2 + spacing.md * 2 + useNavigationBarHeight();
}

// Distance : l'épingle descend et se pose, son ombre s'étire dessous.
function PinIcon({ play, color }: { play: SharedValue<number>; color: string }) {
  const pin = useAnimatedProps(() => {
    const p = play.get();
    return { matrix: [1, 0, 0, 1, 0, -8 * (1 - p)], opacity: p } as object;
  });
  const shadow = useAnimatedProps(() => {
    const k = Math.max(0, (play.get() - 0.4) / 0.6);
    return { matrix: [k, 0, 0, 1, 12 * (1 - k), 0] } as object;
  });
  return (
    <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <AnimatedG animatedProps={pin}>
        <Path d="M12 20s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
        <Circle cx={12} cy={9} r={2.3} />
      </AnimatedG>
      <AnimatedG animatedProps={shadow}>
        <Path d="M9 23h6" />
      </AnimatedG>
    </Svg>
  );
}

// Profil : la silhouette se dessine d'un trait, la tête puis les épaules.
const HEAD_LENGTH = 26;
const BODY_LENGTH = 24;
function ProfileIcon({ play, color }: { play: SharedValue<number>; color: string }) {
  const head = useAnimatedProps(() => ({ strokeDashoffset: HEAD_LENGTH * (1 - Math.min(1, play.get() / 0.6)) }));
  const body = useAnimatedProps(() => ({ strokeDashoffset: BODY_LENGTH * (1 - Math.max(0, (play.get() - 0.3) / 0.7)) }));
  return (
    <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
      <AnimatedCircle cx={12} cy={8} r={4} strokeDasharray={HEAD_LENGTH} animatedProps={head} />
      <AnimatedPath d="M4.5 21a7.5 7.5 0 0 1 15 0" strokeDasharray={BODY_LENGTH} animatedProps={body} />
    </Svg>
  );
}

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'home', label: t('lumiere.nous') },
  { tab: 'distance', label: t('lumiere.distance') },
  { tab: 'profile', label: t('profil.titre') },
];

function TabButton({ tab, label, active, onPress }: { tab: Tab; label: string; active: boolean; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  // Le lys s'ouvre quand Nous est choisi et se replie sinon ; l'épingle et la silhouette rejouent leur
  // entrée à chaque sélection et restent entières au repos.
  const open = useSharedValue(active ? 1 : 0);
  const play = useSharedValue(1);
  const pop = useSharedValue(active ? POP_SCALE : 1);

  useEffect(() => {
    open.set(timing(active ? 1 : 0, DURATION.mascot));
    if (active) {
      play.set(0);
      play.set(timing(1, DURATION.mascot));
    }
    // L'icône de l'onglet ouvert reste grossie de 12 % (Rebond) ; les autres reviennent à leur taille.
    pop.set(spring(active ? POP_SCALE : 1, active ? 'souple' : 'doux'));
  }, [active, open, play, pop]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));

  const press = () => {
    haptics.select();
    if (active) {
      play.set(0);
      play.set(timing(1, DURATION.mascot));
      pop.set(withSequence(spring(POP_SCALE + 0.1, 'vif'), spring(POP_SCALE, 'souple')));
      emitTabReselect(tab);
    } else onPress();
  };

  const color = active ? colors.text : colors.textMuted;
  return (
    <Pressable onPress={press} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }} style={styles.slot}>
      <Reanimated.View style={popStyle}>
        {tab === 'home' ? <Lily size={LILY_SIZE} color={color} open={open} /> : tab === 'distance' ? <PinIcon play={play} color={color} /> : <ProfileIcon play={play} color={color} />}
      </Reanimated.View>
    </Pressable>
  );
}

// La pilule flottante : le contenu passe dessous, flouté en direct. Elle reste au-dessus de la barre d'Android.
// pageDrag : le décalage des pages pendant un glissé entre onglets (App.tsx) ; la pastille le suit au pixel.
// Elle reste montée tout le temps (shown) : son flou n'a pas à se rallumer à chaque retour.
export function BottomBar({ shown, active, onChange, blurTarget, drag: pageDrag }: { shown: boolean; active: Tab; onChange: (tab: Tab) => void; blurTarget: BlurTarget; drag: SharedValue<number> }) {
  const { width: screenWidth } = useWindowDimensions();
  const visible = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    visible.set(withTiming(shown ? 1 : 0, { duration: motion.reduced ? 0 : HIDE_MS, easing: LIGHT_EASE }));
  }, [shown, visible]);
  const barStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, visible.get() * 1.5), transform: [{ translateY: HIDDEN_SHIFT * (1 - visible.get()) }] }));
  // Arrivée par glissé : la pastille est déjà sur le nouvel onglet ; shift retire le glissé tant que les
  // pages n'ont pas fini de se recaler (sinon elle irait un cran trop loin deux images durant).
  const shift = useSharedValue(0);
  useAnimatedReaction(
    () => pageDrag.get(),
    (value) => {
      if (value === 0 && shift.get() !== 0) shift.set(0);
    },
  );
  const styles = useStyles();
  const bottom = useNavigationBarHeight();
  const activeIndex = Math.max(0, TABS.findIndex(({ tab }) => tab === active));
  // Pastille liquide (planche 18) : ses deux bords voyagent séparément. Le bord avant part vite vers
  // l'onglet visé, le bord arrière le rejoint ensuite : la pastille s'étire comme une goutte puis se resserre.
  const leftEdge = useSharedValue(activeIndex);
  const rightEdge = useSharedValue(activeIndex);
  const previous = useRef(activeIndex);

  useEffect(() => {
    const forward = activeIndex > previous.current;
    previous.current = activeIndex;
    const dragged = -pageDrag.get() / screenWidth;
    if (Math.abs(dragged) > 0.5) {
      shift.set(dragged);
      leftEdge.set(activeIndex);
      rightEdge.set(activeIndex);
      return;
    }
    leftEdge.set(timing(activeIndex, forward ? SLIDE_MS : LEAD_MS));
    rightEdge.set(timing(activeIndex, forward ? LEAD_MS : SLIDE_MS));
  }, [activeIndex, leftEdge, rightEdge, pageDrag, screenWidth, shift]);

  // Glisser le doigt le long de la barre : la pastille le suit, un cran à chaque onglet passé, et le
  // lâcher choisit l'onglet le plus proche.
  const last = TABS.length - 1;
  const dragFrom = useSharedValue(activeIndex);
  const dragSlot = useSharedValue(activeIndex);
  const choose = (index: number) => {
    const tab = TABS[index]?.tab;
    if (tab && tab !== active) onChange(tab);
    else {
      leftEdge.set(spring(activeIndex, 'doux'));
      rightEdge.set(spring(activeIndex, 'doux'));
    }
  };
  // Doigt posé sur la barre : la pastille gonfle en bulle (planche « Onglets ») et retombe au lâcher.
  const held = useSharedValue(0);
  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    failOffsetY: [-20, 20],
    onBegin: () => {
      'worklet';
      held.set(spring(1, 'vif'));
    },
    onFinalize: () => {
      'worklet';
      held.set(spring(0, 'souple'));
    },
    onActivate: () => {
      'worklet';
      const from = Math.round(leftEdge.get());
      dragFrom.set(from);
      dragSlot.set(from);
    },
    onUpdate: (event) => {
      'worklet';
      const at = Math.min(last, Math.max(0, dragFrom.get() + event.translationX / SLIDE_STEP));
      // Le bord qui mène colle au doigt, l'autre traîne un peu : la goutte s'étire même en glissant.
      const lead = event.translationX > 0;
      leftEdge.set(lead ? at - (at - leftEdge.get()) * 0.6 : at);
      rightEdge.set(lead ? at : at - (at - rightEdge.get()) * 0.6);
      const slot = Math.round(at);
      if (slot !== dragSlot.get()) {
        dragSlot.set(slot);
        scheduleOnRN(haptics.tick);
      }
    },
    onDeactivate: (event) => {
      'worklet';
      const at = dragFrom.get() + (event.translationX + event.velocityX * 0.08) / SLIDE_STEP;
      scheduleOnRN(choose, Math.min(last, Math.max(0, Math.round(at))));
    },
  });

  const slide = useAnimatedStyle(() => {
    // Glissé des pages : vers la droite (onglet suivant), le bord droit suit le doigt et le gauche traîne
    // (au carré) ; à l'inverse vers la gauche. La goutte s'étire puis se resserre en arrivant.
    const d = Math.max(-1, Math.min(1, -pageDrag.get() / screenWidth - shift.get()));
    const lead = d;
    const trail = Math.sign(d) * d * d;
    const l0 = Math.min(leftEdge.get(), rightEdge.get()) + (d > 0 ? trail : lead);
    const r0 = Math.max(leftEdge.get(), rightEdge.get()) + (d > 0 ? lead : trail);
    const left = Math.max(0, Math.min(last, l0));
    const right = Math.max(left, Math.min(last, r0));
    const h = held.get();
    return { width: SLOT_WIDTH + (right - left) * SLIDE_STEP, transform: [{ translateX: left * SLIDE_STEP }, { scaleX: 1 + 0.1 * h }, { scaleY: 1 + 0.16 * h }] };
  });

  // Le numéro natif de la cible (les pages). La vue floue le résout elle-même à chaque image : même s'il
  // arrive après elle, le verre apparaît dès qu'il est connu, sans jamais rester bloqué.
  const [targetId, setTargetId] = useState<number | null>(null);
  useEffect(() => {
    let frame = 0;
    let tries = 0;
    const find = () => {
      const id = blurTarget.current ? findNodeHandle(blurTarget.current as never) : null;
      if (id) setTargetId(id);
      else if (tries++ < FIND_TARGET_FRAMES) frame = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frame);
  }, [blurTarget]);

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottom + spacing.md }]}>
      <Reanimated.View pointerEvents={shown ? 'auto' : 'none'} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={barStyle}>
        <GestureDetector gesture={pan}>
          <View collapsable={false} style={styles.bar} accessibilityRole="tablist">
            {/* Le verre : flou et saturation en direct, voile, puis le filet par-dessus (il s'adapte à ce qui
                passe dessous). */}
            <NebulaBlurView
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              targetId={targetId}
              blurRadius={BLUR_SIGMA}
              saturation={BLUR_SATURATION}
              tint={fixed.tabBarTint}
              fallbackColor={fixed.tabBarFallback}
              edgeColor={fixed.tabBarEdge}
              edgeWidth={EDGE_WIDTH}
              cornerRadius={BAR_RADIUS}
            />
            <Reanimated.View style={[styles.indicator, slide]} />
            {TABS.map(({ tab, label }) => (
              <TabButton key={tab} tab={tab} label={label} active={tab === active} onPress={() => onChange(tab)} />
            ))}
          </View>
        </GestureDetector>
      </Reanimated.View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  // L'ombre de la planche porte sur la pilule ; le verre lui-même est découpé par la vue floue.
  bar: {
    flexDirection: 'row',
    gap: SLOT_GAP,
    padding: BAR_PADDING,
    borderRadius: BAR_RADIUS,
    boxShadow: `0px 10px 30px ${fixed.tabBarShadow}`,
  },
  indicator: {
    position: 'absolute',
    top: BAR_PADDING,
    left: BAR_PADDING,
    width: SLOT_WIDTH,
    height: SLOT_HEIGHT,
    borderRadius: SLOT_HEIGHT / 2,
    backgroundColor: colors.elevatedActive,
  },
  slot: {
    width: SLOT_WIDTH,
    height: SLOT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
