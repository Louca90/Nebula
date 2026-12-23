import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type AccessibilityState, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Reanimated, { cubicBezier, Easing, useAnimatedStyle, useSharedValue, withTiming, type CSSAnimationKeyframes, type EntryExitAnimationFunction } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';

import { NebulaLiquidView } from '../../modules/pear-native/liquid';
import { useMediaUri } from '../chat/media';
import { useFollow } from '../components/follow';
import { haptics } from '../haptics';
import { FONT, fixed, motion, textSheet } from '../theme';
import { LIGHTS, toneSolid, type LightColor } from '../tones';
import { Glyph, type GlyphName } from './Glyph';
import { LIGHT_EASE } from './page';

// Les pièces de la planche « Une seule lumière » : mêmes tailles, mêmes courbes, mêmes durées.
const L = fixed.light;
const EASE_CSS = cubicBezier(0.3, 0.75, 0.15, 1);

const palettes = Object.fromEntries(Object.entries(LIGHTS).map(([name, rgb]) => [name, [...rgb, 0, 0, 0]])) as Record<LightColor, number[]>;

// Le plein d'un bouton : la couleur de l'action, où une nappe claire à grain passe lentement. progress : le
// bouton se remplit de gauche à droite (téléchargement).
export function ToneFill({ tone = 'violet', seed = 0, progress = 1 }: { tone?: LightColor; seed?: number; progress?: number }) {
  return <NebulaLiquidView pointerEvents="none" style={StyleSheet.absoluteFill} mode={11} progress={progress} still={motion.reduced} seed={seed} palette={palettes[tone]} />;
}

// La lueur à grain qui fait lentement le tour du bord, à l'intérieur (bulles, carte, photo de profil).
// corner : le rayon des coins, pour que la lueur les suive ; c'est le parent qui rogne.
export function EdgeGlow({ color = 'violet', width = 40, corner = 0, seed = 0 }: { color?: LightColor; width?: number; corner?: number; seed?: number }) {
  return <NebulaLiquidView pointerEvents="none" style={StyleSheet.absoluteFill} mode={10} unit={width} inner={corner} seed={seed} progress={1} still={motion.reduced} palette={palettes[color]} />;
}

// Le fond d'une pochette vide : une nappe de lumière en travers.
export function CoverGlow({ color = 'violet' }: { color?: LightColor }) {
  return <NebulaLiquidView pointerEvents="none" style={StyleSheet.absoluteFill} mode={12} progress={1} still={motion.reduced} palette={palettes[color]} />;
}

// --- Mouvements au repos ---

type Loop = { frames: CSSAnimationKeyframes; seconds: number; back?: boolean; timing?: 'ease-in-out' | 'linear' };
const LOOPS = {
  // Une icône après l'autre penche un peu, jamais toutes ensemble.
  wiggle: { seconds: 9.6, frames: { '0%': { transform: [{ rotate: '0deg' }] }, '4%': { transform: [{ rotate: '-13deg' }] }, '8%': { transform: [{ rotate: '10deg' }] }, '12%': { transform: [{ rotate: '-4deg' }] }, '16%': { transform: [{ rotate: '0deg' }] }, '100%': { transform: [{ rotate: '0deg' }] } } },
  // Le grand nombre descend un peu dans l'horizon, puis remonte.
  sink: { seconds: 9, back: true, frames: { from: { transform: [{ translateY: 0 }] }, to: { transform: [{ translateY: 20 }] } } },
  float: { seconds: 4.5, back: true, frames: { from: { transform: [{ translateY: 3 }] }, to: { transform: [{ translateY: -7 }] } } },
  breathe: { seconds: 3.6, back: true, frames: { from: { opacity: 1 }, to: { opacity: 0.45 } } },
  tilt: { seconds: 7, back: true, frames: { from: { transform: [{ perspective: 800 }, { rotateY: '-9deg' }, { rotateX: '3deg' }] }, to: { transform: [{ perspective: 800 }, { rotateY: '9deg' }, { rotateX: '-3deg' }] } } },
  colon: { seconds: 2, frames: { '0%': { opacity: 1 }, '45%': { opacity: 1 }, '65%': { opacity: 0.18 }, '80%': { opacity: 0.18 }, '100%': { opacity: 1 } } },
  echo: { seconds: 6, frames: { '0%': { opacity: 1 }, '28%': { opacity: 0.5 }, '55%': { opacity: 1 }, '100%': { opacity: 1 } } },
  dot: { seconds: 1.1, frames: { '0%': { opacity: 0.3 }, '30%': { opacity: 1 }, '60%': { opacity: 0.3 }, '100%': { opacity: 0.3 } } },
  beat: { seconds: 1.1, frames: { '0%': { transform: [{ scale: 1 }] }, '14%': { transform: [{ scale: 1.07 }] }, '30%': { transform: [{ scale: 1.03 }] }, '45%': { transform: [{ scale: 1 }] }, '100%': { transform: [{ scale: 1 }] } } },
  ridge: { seconds: 2.4, back: true, frames: { from: { opacity: 1 }, to: { opacity: 0.45 } } },
} satisfies Record<string, Loop>;

// Un mouvement qui tourne en boucle, joué par Reanimated sur le fil de l'interface.
export function Idle({ kind, delay = 0, on = true, style, children }: { kind: keyof typeof LOOPS; delay?: number; on?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const loop: Loop = LOOPS[kind];
  if (motion.reduced || !on) return <View style={style}>{children}</View>;
  return (
    <Reanimated.View
      style={[
        style,
        {
          animationName: loop.frames,
          animationDuration: `${loop.seconds}s`,
          animationDelay: `${delay}s`,
          animationIterationCount: 'infinite',
          animationDirection: loop.back ? 'alternate' : 'normal',
          animationTimingFunction: loop.timing ?? 'ease-in-out',
        },
      ]}
    >
      {children}
    </Reanimated.View>
  );
}

// Les trois points de « écrit… ».
export function TypingDots({ color = L.soft }: { color?: string }) {
  return (
    <View style={styles.dots}>
      {[0, 1, 2].map((i) => (
        <Idle key={i} kind="dot" delay={i * 0.15}>
          <View style={[styles.dotBall, { backgroundColor: color }]} />
        </Idle>
      ))}
    </View>
  );
}

// --- Textes ---

// Un texte qui change : le nouveau monte de 8 points en apparaissant (320 ms).
export const swapIn: EntryExitAnimationFunction = () => {
  'worklet';
  const config = { duration: 320, easing: LIGHT_EASE };
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 8 }] },
    animations: { opacity: withTiming(1, config), transform: [{ translateY: withTiming(0, config) }] },
  };
};

export function SwapText({ text, style, numberOfLines, id }: { text: string; style?: StyleProp<TextStyle>; numberOfLines?: number; id?: string }) {
  return (
    <Reanimated.Text key={id ?? text} entering={motion.reduced ? undefined : swapIn} style={style} numberOfLines={numberOfLines}>
      {text}
    </Reanimated.Text>
  );
}

// La largeur d'un caractère de Host Grotesk Medium, en fraction de sa taille (un peu large, pour ne jamais déborder).
const CHAR = 0.68;
export function fitSize(text: string, size: number, spacing: number, width: number) {
  const chars = [...text].length || 1;
  return Math.min(size, width / (chars * (CHAR + spacing)));
}

// Un grand signe posé sur l'horizon : il s'efface vers le bas, comme s'il s'y enfonçait.
export function SunkText({ text, size, width, height, baseline, spacing = -0.075, color = L.ink }: { text: string; size: number; width: number; height: number; baseline: number; spacing?: number; color?: string }) {
  return (
    <Svg width={width} height={height + 24}>
      <Defs>
        <LinearGradient id="sunk" gradientUnits="userSpaceOnUse" x1={0} y1={height * 0.4} x2={0} y2={height * 0.9}>
          <Stop offset={0} stopColor={color} stopOpacity={1} />
          <Stop offset={1} stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <SvgText x={width / 2} y={baseline} fontSize={size} fontFamily={FONT} fontWeight="500" letterSpacing={spacing * size} textAnchor="middle" fill="url(#sunk)">
        {text}
      </SvgText>
    </Svg>
  );
}

// Un compteur dont chaque chiffre roule (220 ms) quand il change.
function RollDigit({ char, size, color }: { char: string; size: number; color: string }) {
  const [pair, setPair] = useState({ now: char, before: '' });
  const at = useSharedValue(1);
  if (pair.now !== char) setPair({ now: char, before: pair.now });
  useEffect(() => {
    if (!pair.before || motion.reduced) return;
    at.set(0);
    at.set(withTiming(1, { duration: 220, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
  }, [pair, at]);
  const line = size * 0.82;
  const inStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - at.get()) * line * 1.12 }] }));
  const outStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -at.get() * line * 1.12 }] }));
  const text = { fontSize: size, lineHeight: size * 1.2, marginTop: -size * 0.2, color };
  return (
    <View style={{ height: line, overflow: 'hidden' }}>
      <Reanimated.Text style={[styles.roll, text, inStyle]}>{pair.now}</Reanimated.Text>
      {!!pair.before && <Reanimated.Text style={[styles.roll, styles.rollOut, text, outStyle]}>{pair.before}</Reanimated.Text>}
    </View>
  );
}

export function RollNumber({ value, size, color = L.ink }: { value: number; size: number; color?: string }) {
  const chars = [...String(value)];
  return (
    <View style={styles.row} accessible accessibilityLabel={String(value)}>
      {chars.map((char, index) => (
        <RollDigit key={chars.length - index} char={char} size={size} color={color} />
      ))}
    </View>
  );
}

// --- Boutons ---

export function usePress(to = 0.98) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const go = (value: number) => scale.set(withTiming(value, { duration: motion.reduced ? 0 : 180, easing: Easing.out(Easing.quad) }));
  return { style, onPressIn: () => go(to), onPressOut: () => go(1) };
}

type LightButtonProps = {
  label: string;
  onPress: () => void;
  icon?: GlyphName;
  // La couleur de l'action ; sans couleur, un bouton gris. Tous les boutons ont la même taille.
  color?: LightColor;
  // Le bouton se remplit (téléchargement) : 0 à 1.
  progress?: number;
  onSheet?: boolean;
  disabled?: boolean;
  before?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function LightButton({ label, onPress, icon, color, progress = 1, onSheet, disabled, before, style }: LightButtonProps) {
  const press = usePress();
  const follow = useFollow();
  return (
    <Reanimated.View {...follow.handlers} style={[style, follow.style, disabled && styles.off]}>
    <Reanimated.View style={press.style}>
      <Pressable
        onPress={() => {
          haptics.action();
          onPress();
        }}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.button, onSheet && styles.buttonOnSheet, !!color && progress >= 1 && { backgroundColor: toneSolid(color) }]}
      >
        {color && <ToneFill tone={color} progress={progress} seed={(label.length * 3.7) % 20} />}
        <Reanimated.View key={label} entering={motion.reduced ? undefined : swapIn} style={styles.buttonIn}>
          {before}
          {icon && <Glyph name={icon} color={L.ink} alive />}
          <Text style={styles.buttonText} numberOfLines={1}>
            {label}
          </Text>
        </Reanimated.View>
      </Pressable>
    </Reanimated.View>
    </Reanimated.View>
  );
}

type RoundProps = {
  icon: GlyphName;
  label: string;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  size?: number;
  // Allumé : le rond devient clair.
  active?: boolean;
  background?: string;
  color?: string;
  role?: 'button' | 'switch';
  disabled?: boolean;
  viewRef?: Ref<View>;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

export function Round({ icon, label, onPress, onLongPress, delayLongPress, size = 60, active, background, color, role = 'button', disabled, viewRef, style, children }: RoundProps) {
  const press = usePress();
  const follow = useFollow();
  const state: AccessibilityState = active === undefined ? { disabled } : role === 'switch' ? { checked: active, disabled } : { selected: active, disabled };
  const small = size <= 50;
  return (
    <Reanimated.View {...follow.handlers} style={[style, follow.style]}>
    <Reanimated.View style={press.style}>
      <Pressable
        ref={viewRef as never}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={delayLongPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={disabled}
        hitSlop={small ? 6 : 0}
        accessibilityRole={role}
        accessibilityLabel={label}
        accessibilityState={state}
      >
        <Reanimated.View style={[styles.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: active ? L.ink : (background ?? (small ? L.small : L.raised)) }, fadeColor]}>
          <Glyph name={icon} color={active ? L.onInk : (color ?? L.ink)} />
          {children}
        </Reanimated.View>
      </Pressable>
    </Reanimated.View>
    </Reanimated.View>
  );
}

const fadeColor = { transitionProperty: 'backgroundColor', transitionDuration: '300ms' } as const;

// Un geste de l'accueil : un rond et son nom dessous ; l'icône penche à son tour.
export function RoundAction({ icon, label, turn = 0, children, ...round }: RoundProps & { turn?: number }) {
  return (
    <View style={styles.action}>
      <Idle kind="wiggle" delay={1 + turn * 1.6}>
        <Round icon={icon} label={label} {...round}>
          {children}
        </Round>
      </Idle>
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// Un interrupteur (50 × 30).
export function LightSwitch({ value, onChange, label }: { value: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onChange(!value);
      }}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
    >
      <Reanimated.View style={[styles.switch, { backgroundColor: value ? L.switchOn : L.switchOff }, fadeColor]}>
        <Reanimated.View style={[styles.knob, { transform: [{ translateX: value ? 20 : 0 }] }, slideKnob]} />
      </Reanimated.View>
    </Pressable>
  );
}

const slideKnob = { transitionProperty: 'transform', transitionDuration: '300ms', transitionTimingFunction: EASE_CSS } as const;

// Les petits points d'une série : celui de l'info affichée s'allonge.
export function PageDots({ count, at }: { count: number; at: number }) {
  return (
    <View style={styles.pageDots}>
      {Array.from({ length: count }, (_, i) => (
        <Reanimated.View key={i} style={[styles.pageDot, { width: i === at ? 16 : 5, backgroundColor: i === at ? L.pale : L.dot }, growDot]} />
      ))}
    </View>
  );
}

const growDot = { transitionProperty: ['width', 'backgroundColor'] as ('width' | 'backgroundColor')[], transitionDuration: '400ms' as const, transitionTimingFunction: EASE_CSS };

// La photo, ou à défaut l'initiale.
export function Face({ uri, name, size }: { uri?: string | null; name: string; size: number }) {
  const source = useMediaUri(uri, { scope: 'app' });
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (source) return <Image source={{ uri: source }} style={shape} resizeMode="cover" />;
  return (
    <View style={[styles.face, shape]}>
      <Text style={[styles.faceText, { fontSize: size * 0.4, lineHeight: size * 0.52 }]}>{[...(name.trim() || '?')][0].toUpperCase()}</Text>
    </View>
  );
}

// L'en-tête d'une page : le retour, le titre, une action à droite.
export function LightHeader({ title, onBack, backLabel, children }: { title?: string; onBack: () => void; backLabel: string; children?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Round icon="back" label={backLabel} size={44} onPress={onBack} />
      <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
        {title ?? ''}
      </Text>
      {children}
    </View>
  );
}

// L'heure et le compte à rebours : une valeur relue à chaque seconde, seulement quand la page est devant.
export function useSeconds(on = true) {
  const [, setTick] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => {
    if (!on) return;
    timer.current = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer.current);
  }, [on]);
  return Date.now();
}

const styles = textSheet({
  row: { flexDirection: 'row' },
  dots: { flexDirection: 'row', gap: 5, height: 23, alignItems: 'center' },
  dotBall: { width: 7, height: 7, borderRadius: 4 },
  roll: { fontWeight: '500', textAlign: 'center' },
  rollOut: { position: 'absolute', left: 0, right: 0 },
  button: { height: 56, borderRadius: 28, overflow: 'hidden', backgroundColor: L.raised },
  buttonOnSheet: { backgroundColor: L.sheetButton },
  buttonIn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20 },
  buttonText: { fontSize: 16, fontWeight: '600', color: L.ink },
  off: { opacity: 0.5 },
  round: { alignItems: 'center', justifyContent: 'center' },
  action: { flex: 1, alignItems: 'center', gap: 8 },
  actionLabel: { fontSize: 13, fontWeight: '500', color: L.label },
  switch: { width: 50, height: 30, borderRadius: 15 },
  knob: { position: 'absolute', top: 3, left: 3, width: 24, height: 24, borderRadius: 12, backgroundColor: fixed.white },
  pageDots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 12, height: 5 },
  pageDot: { height: 5, borderRadius: 3 },
  face: { alignItems: 'center', justifyContent: 'center', backgroundColor: L.face },
  faceText: { fontWeight: '600', color: L.onFace },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '600', color: L.ink },
});
