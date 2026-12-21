import { ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { haptics } from '../haptics';
import { DURATION, EASE, morph, timing } from '../motion';
import { fixed } from '../theme';
import { toneSolid, type Tone } from '../tones';
import { useFollow } from './follow';
import { LiquidFill, type Look } from './liquid';
import { GrainOverlay } from './nebula';
import { useSize } from './pressLight';

// Le bouton qui change de forme (planche « Boutons vivants ») : sa taille et ses coins glissent d'un état à
// l'autre, le texte part et revient dans un flou, la couleur du dégradé fond vers celle de l'action. Rien ne
// rebondit et rien ne s'étire : le dégradé, lui, garde sa taille, le bouton ne fait que le découper.
const TEXT_IN = 300;
const TEXT_OUT = 160;
const TEXT_DELAY = 90;
const BLUR = 8;
const PAD = 22;
const PAIR_GAP = 8;

// L'ancien texte s'efface en se resserrant un peu.
const layerOut: EntryExitAnimationFunction = () => {
  'worklet';
  const config = { duration: TEXT_OUT, easing: EASE, reduceMotion: ReduceMotion.System };
  return { initialValues: { opacity: 1, transform: [{ scale: 1 }] }, animations: { opacity: withTiming(0, config), transform: [{ scale: withTiming(0.96, config) }] } };
};

// Le nouveau arrive flou et se met au point. first : le contenu de départ est là tout de suite.
function Layer({ first, onWidth, children }: { first: boolean; onWidth: (width: number) => void; children: ReactNode }) {
  const shown = useSharedValue(first ? 1 : 0);
  useEffect(() => {
    if (!first) shown.set(withDelay(TEXT_DELAY, withTiming(1, { duration: TEXT_IN, easing: EASE, reduceMotion: ReduceMotion.System })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule entrée par contenu
  }, []);
  const style = useAnimatedStyle(() => {
    const p = shown.get();
    return { opacity: p, filter: [{ blur: BLUR * (1 - p) }], transform: [{ scale: 0.96 + 0.04 * p }] };
  });
  return (
    <Reanimated.View exiting={layerOut} onLayout={(event) => onWidth(event.nativeEvent.layout.width)}>
      <Reanimated.View style={style}>{children}</Reanimated.View>
    </Reanimated.View>
  );
}

type MorphProps = {
  // L'état affiché : quand il change, le contenu passe au suivant.
  step: string;
  children: ReactNode;
  tone?: Tone;
  look?: Look;
  // Fumé : le bouton discret, sans dégradé (il peut passer au dégradé d'un état à l'autre).
  surface?: 'liquid' | 'smoke';
  // Sans largeur, le bouton prend celle de son contenu.
  width?: number;
  height?: number;
  radius?: number;
  // La plus grande taille possible : celle du dégradé, qui ne bouge jamais.
  maxWidth?: number;
  maxHeight?: number;
  seed?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
};

export function Morph({ step, children, tone = 'violet', look = 'liquide', surface = 'liquid', width, height = 52, radius, maxWidth, maxHeight, seed = 0, onPress, onPressIn, onPressOut, onLongPress, disabled, label, style }: MorphProps) {
  const screen = useWindowDimensions();
  const canvasWidth = maxWidth ?? screen.width - 40;
  const canvasHeight = Math.max(height, maxHeight ?? height);
  const [content, setContent] = useState(0);
  const target = Math.min(canvasWidth, width ?? (content > 0 ? Math.max(height, content + PAD * 2) : 0));
  const corner = Math.min(radius ?? height / 2, height / 2);
  const w = useSharedValue(target);
  const h = useSharedValue(height);
  const r = useSharedValue(corner);
  const press = useSharedValue(1);
  const follow = useFollow();
  const placed = useRef(target > 0);
  useEffect(() => {
    if (target <= 0) return;
    if (!placed.current) {
      placed.current = true;
      w.set(target);
      return;
    }
    w.set(morph(target));
    h.set(morph(height));
    r.set(morph(corner));
  }, [target, height, corner, w, h, r]);
  const box = useAnimatedStyle(() => ({ opacity: Math.min(1, w.get() / 24), width: w.get(), height: h.get(), borderRadius: r.get(), transform: [{ translateX: follow.x.get() }, { translateY: follow.y.get() }, { scale: press.get() }] }));
  const first = useRef(step);
  const changed = useRef(false);
  if (step !== first.current) changed.current = true;
  const body = (
    <Reanimated.View style={[styles.box, surface === 'liquid' ? { backgroundColor: toneSolid(tone) } : styles.smoke, box]}>
      <View pointerEvents="box-none" style={[styles.canvas, { width: canvasWidth, height: canvasHeight, marginLeft: -canvasWidth / 2, marginTop: -canvasHeight / 2 }]}>
        {surface === 'liquid' ? <LiquidFill look={look} tone={tone} unit={52} seed={seed} /> : <GrainOverlay opacity={0.25} />}
        <Layer key={step} first={!changed.current} onWidth={setContent}>
          {children}
        </Layer>
      </View>
    </Reanimated.View>
  );
  // Sans action (il pose une question, il attend) : ses propres boutons, eux, restent touchables.
  const idle = !onPress && !onLongPress;
  return (
    <Pressable
      {...(idle ? {} : follow.handlers)}
      disabled={disabled || idle}
      accessible={!idle}
      onPress={() => {
        haptics.action();
        onPress?.();
      }}
      onLongPress={onLongPress}
      onPressIn={() => {
        press.set(timing(0.97, DURATION.press));
        onPressIn?.();
      }}
      onPressOut={() => {
        press.set(timing(1, DURATION.press));
        onPressOut?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.wrap, disabled && styles.disabled, style]}
    >
      {body}
    </Pressable>
  );
}

// Le contenu habituel : une icône et un texte blanc.
export function MorphLabel({ icon, text, small }: { icon?: ReactNode; text: string; small?: boolean }) {
  return (
    <View style={styles.row}>
      {icon}
      <Text style={[styles.label, small && styles.labelSmall]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const RING = 2 * Math.PI * 12;

// L'anneau d'un envoi ou d'un téléchargement, au vrai pourcentage (0 à 1).
export function MorphRing({ progress, size = 30 }: { progress: number; size?: number }) {
  const level = useSharedValue(progress);
  useEffect(() => {
    level.set(timing(Math.min(1, Math.max(0, progress)), 260));
  }, [progress, level]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: RING * (1 - level.get()) }));
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30" style={styles.turn}>
      <Circle cx={15} cy={15} r={12} fill="none" stroke={fixed.onLiquidPressed} strokeWidth={3} />
      <AnimatedCircle cx={15} cy={15} r={12} fill="none" stroke={fixed.white} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${RING} ${RING}`} animatedProps={props} />
    </Svg>
  );
}

const CHECK = 24;
// La coche qui se dessine.
export function MorphCheck({ size = 20, color = fixed.white }: { size?: number; color?: string }) {
  const draw = useSharedValue(0);
  useEffect(() => {
    draw.set(withDelay(TEXT_DELAY + 60, timing(1, 260)));
  }, [draw]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: CHECK * (1 - draw.get()) }));
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <AnimatedPath d="M5 12.5 10 17 19 7" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={CHECK} animatedProps={props} />
    </Svg>
  );
}

// Un petit bouton posé sur un dégradé : blanc plein (l'action) ou translucide (l'autre choix).
export function OnLiquid({ label, solid, big, onPress, style }: { label: string; solid?: boolean; big?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.mini, big && styles.miniBig, solid && styles.miniSolid, pressed && (solid ? styles.pressed : styles.miniPressed), style]}>
      <Text style={[styles.miniLabel, styles.miniWide, solid && styles.miniLabelSolid]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
}

// Le bouton qui pose lui-même la question : il grandit, « Garder » le referme, l'autre fait l'action.
const ASK_HEIGHT = 136;
export function AskButton({ label, question, keep, confirm, icon, tone = 'rouge', surface = 'liquid', maxWidth = 300, onConfirm, style }: { label: string; question: string; keep: string; confirm: string; icon?: ReactNode; tone?: Tone; surface?: 'liquid' | 'smoke'; maxWidth?: number; onConfirm: () => void; style?: StyleProp<ViewStyle> }) {
  const [asking, setAsking] = useState(false);
  return (
    <Morph
      step={asking ? 'ask' : 'rest'}
      tone={tone}
      surface={asking ? 'liquid' : surface}
      width={asking ? maxWidth : undefined}
      height={asking ? ASK_HEIGHT : 52}
      radius={asking ? 34 : 26}
      maxWidth={maxWidth}
      maxHeight={ASK_HEIGHT}
      onPress={asking ? undefined : () => setAsking(true)}
      label={label}
      style={style}
    >
      {asking ? (
        <View style={[styles.ask, { width: maxWidth }]}>
          <Text style={styles.question}>{question}</Text>
          <View style={styles.pair}>
            <OnLiquid label={keep} onPress={() => setAsking(false)} style={styles.flex} />
            <OnLiquid
              solid
              label={confirm}
              onPress={() => {
                haptics.action();
                onConfirm();
              }}
              style={styles.flex}
            />
          </View>
        </View>
      ) : (
        <MorphLabel icon={icon} text={label} />
      )}
    </Morph>
  );
}

// Le bouton qui répond : il se resserre ou s'élargit autour du nouveau texte (« Copié »), puis redevient
// lui-même. onPress fait l'action tout de suite.
export function DoneButton({ label, done, icon, tone = 'bleu', surface = 'liquid', height, onPress, style }: { label: string; done: string; icon?: ReactNode; tone?: Tone; surface?: 'liquid' | 'smoke'; height?: number; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const [ok, setOk] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Morph
      step={ok ? 'done' : 'rest'}
      tone={ok ? 'vert' : tone}
      surface={ok ? 'liquid' : surface}
      height={height}
      onPress={() => {
        onPress();
        setOk(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setOk(false), DONE_MS);
      }}
      label={ok ? done : label}
      style={style}
    >
      <MorphLabel icon={ok ? <MorphCheck /> : icon} text={ok ? done : label} />
    </Morph>
  );
}
const DONE_MS = 1700;

// Envoyer : le bouton devient un rond avec sa coche, dit « Envoyé », puis onDone (la feuille se ferme).
export function SendButton({ label, done, icon, tone = 'violet', disabled, onPress, onDone, style }: { label: string; done: string; icon?: ReactNode; tone?: Tone; disabled?: boolean; onPress: () => void; onDone?: () => void; style?: StyleProp<ViewStyle> }) {
  const [step, setStep] = useState<'rest' | 'ring' | 'done'>('rest');
  const latest = useRef(onDone);
  latest.current = onDone;
  useEffect(() => {
    if (step === 'rest') return;
    const timer = setTimeout(() => (step === 'ring' ? setStep('done') : latest.current?.()), step === 'ring' ? RING_MS : SENT_MS);
    return () => clearTimeout(timer);
  }, [step]);
  return (
    <Morph
      step={step === 'rest' ? label : step}
      tone={step === 'done' ? 'vert' : tone}
      surface={disabled ? 'smoke' : 'liquid'}
      width={step === 'ring' ? 52 : undefined}
      disabled={disabled}
      onPress={
        step === 'rest'
          ? () => {
              onPress();
              setStep('ring');
            }
          : undefined
      }
      label={step === 'done' ? done : label}
      style={style}
    >
      {step === 'ring' ? <MorphRing progress={1} /> : <MorphLabel icon={step === 'done' ? <MorphCheck /> : icon} text={step === 'done' ? done : label} />}
    </Morph>
  );
}
const RING_MS = 420;
const SENT_MS = 620;

// Accepter ou refuser : le choix fait, un bouton avale l'autre, dit le résultat, puis l'action se fait.
export function ChoicePair({ yes, no, yesDone, noDone, yesIcon, noIcon, yesTone = 'vert', height = 48, onYes, onNo }: { yesTone?: Tone; yes: string; no: string; yesDone: string; noDone: string; yesIcon?: ReactNode; noIcon?: ReactNode; height?: number; onYes: () => void; onNo: () => void }) {
  const [chosen, setChosen] = useState<'yes' | 'no' | null>(null);
  const done = useRef(false);
  const latest = useRef({ onYes, onNo });
  latest.current = { onYes, onNo };
  // Quitter l'écran pendant l'animation ne perd pas le choix.
  useEffect(() => {
    if (!chosen) return;
    const run = () => {
      if (done.current) return;
      done.current = true;
      if (chosen === 'yes') latest.current.onYes();
      else latest.current.onNo();
    };
    const timer = setTimeout(run, CHOICE_MS);
    return () => {
      clearTimeout(timer);
      run();
    };
  }, [chosen]);
  const { size, onLayout } = useSize();
  const width = size.width;
  const half = (width - PAIR_GAP) / 2;
  const side = (which: 'yes' | 'no') => {
    const mine = chosen === which;
    const label = which === 'yes' ? yes : no;
    const said = which === 'yes' ? yesDone : noDone;
    return (
      <Morph
        step={mine ? 'said' : 'rest'}
        tone={which === 'yes' ? yesTone : 'rouge'}
        surface={which === 'yes' || mine ? 'liquid' : 'smoke'}
        width={chosen ? (mine ? width - PAIR_GAP : 0.01) : half}
        height={height}
        maxWidth={width}
        onPress={chosen ? undefined : () => setChosen(which)}
        label={mine ? said : label}
      >
        <MorphLabel small={height < 48} icon={mine ? which === 'yes' ? <MorphCheck /> : noIcon : which === 'yes' ? yesIcon : noIcon} text={mine ? said : label} />
      </Morph>
    );
  };
  return (
    <View onLayout={onLayout} style={[styles.choice, { minHeight: height }]}>
      {width > 0 && side('yes')}
      {width > 0 && side('no')}
    </View>
  );
}
const CHOICE_MS = 800;

// Télécharger : le bouton s'aplatit en barre qui se remplit au vrai pourcentage, puis redevient un bouton.
// progress : null quand rien ne se télécharge.
const BAR = 14;
export function DownloadButton({ label, progress, icon, tone = 'bleu', onPress }: { label: string; progress: number | null; icon?: ReactNode; tone?: Tone; onPress: () => void }) {
  const { size, onLayout } = useSize();
  const loading = progress !== null;
  return (
    <View onLayout={onLayout} style={styles.download} accessibilityLiveRegion="polite" accessibilityLabel={loading ? `${Math.round(progress * 100)} %` : undefined}>
      {size.width > 0 && (
        <Morph
          step={loading ? 'bar' : label}
          tone={tone}
          surface={loading ? 'smoke' : 'liquid'}
          width={loading ? size.width : undefined}
          height={loading ? BAR : 52}
          maxWidth={size.width}
          maxHeight={52}
          onPress={loading ? undefined : onPress}
          label={label}
        >
          {loading ? <Bar progress={progress} width={size.width} tone={tone} /> : <MorphLabel icon={icon} text={label} />}
        </Morph>
      )}
    </View>
  );
}

// Le dégradé fait toute la barre : la découpe avance, lui ne bouge pas.
function Bar({ progress, width, tone }: { progress: number; width: number; tone: Tone }) {
  const level = useSharedValue(progress);
  useEffect(() => {
    level.set(timing(Math.min(1, Math.max(0, progress)), 260));
  }, [progress, level]);
  const clip = useAnimatedStyle(() => ({ width: Math.max(BAR, width * level.get()) }));
  return (
    <View style={{ width, height: BAR }}>
      <Reanimated.View style={[styles.bar, clip]}>
        <View style={{ width, height: BAR }}>
          <LiquidFill look="liquide" tone={tone} unit={52} />
        </View>
      </Reanimated.View>
    </View>
  );
}

// Tenir pour effacer : le rouge gagne tout le bouton pendant qu'on tient ; relâché avant la fin, il repart.
const HOLD_MS = 900;
export function HoldButton({ label, onDone, height = 34 }: { label: string; onDone: () => void; height?: number }) {
  const { size, onLayout } = useSize();
  const [held, setHeld] = useState(false);
  const level = useSharedValue(0);
  const grow = useSharedValue(0);
  const clip = useAnimatedStyle(() => ({ width: size.width * level.get() }));
  const box = useAnimatedStyle(() => ({ paddingHorizontal: 14 + 8 * grow.get() }));
  return (
    <Pressable
      onPressIn={() => {
        setHeld(true);
        grow.set(morph(1));
        level.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear }));
      }}
      onPressOut={() => {
        grow.set(morph(0));
        level.set(morph(0));
        setTimeout(() => setHeld(false), 400);
      }}
      onLongPress={() => {
        haptics.thud();
        onDone();
      }}
      delayLongPress={HOLD_MS}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={onDone}
    >
      <Reanimated.View onLayout={onLayout} style={[styles.hold, { height, borderRadius: height / 2 }, box]}>
        <Reanimated.View pointerEvents="none" style={[styles.holdFill, clip]}>{held && <View style={{ width: size.width, height }}><LiquidFill look="liquide" tone="rouge" unit={52} /></View>}</Reanimated.View>
        <Text style={styles.holdLabel}>{label}</Text>
      </Reanimated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  box: { overflow: 'hidden' },
  smoke: { backgroundColor: fixed.smokeButton, borderWidth: 1, borderColor: fixed.smokeEdge },
  canvas: { position: 'absolute', left: '50%', top: '50%', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 15, fontWeight: '700', color: fixed.white, textShadowColor: fixed.liquidText, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  labelSmall: { fontSize: 14 },
  turn: { transform: [{ rotate: '-90deg' }] },
  mini: { height: 42, paddingHorizontal: 16, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.onLiquidSoft },
  miniBig: { height: 52, borderRadius: 26 },
  miniSolid: { backgroundColor: fixed.white },
  miniPressed: { backgroundColor: fixed.onLiquidPressed },
  pressed: { opacity: 0.85 },
  miniLabel: { fontSize: 14, fontWeight: '700', color: fixed.white },
  miniWide: { width: '100%', textAlign: 'center' },
  miniLabelSolid: { color: fixed.onGrainButton },
  ask: { paddingHorizontal: 18, gap: 16 },
  question: { fontSize: 15, fontWeight: '700', textAlign: 'center', color: fixed.white },
  pair: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  disabled: { opacity: 0.5 },
  download: { alignSelf: 'stretch', height: 52, justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, top: 0, height: BAR, borderRadius: BAR / 2, overflow: 'hidden' },
  hold: { overflow: 'hidden', justifyContent: 'center', backgroundColor: fixed.onLiquidSoft },
  holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  holdLabel: { fontSize: 13, fontWeight: '700', color: fixed.white },
  choice: { flexDirection: 'row', gap: PAIR_GAP },
});
