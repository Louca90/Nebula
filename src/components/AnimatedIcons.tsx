import { ReactNode, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { timing } from '../motion';
import { useColors } from '../theme';

// Les icônes de la planche « Icônes » : chacune garde son dessin, un seul de ses éléments bouge, une
// fois, au moment de l'action (moins de 300 ms, aucun rebond). Les tracés sont ceux de lucide, sur 24.
// La partie qui bouge est un calque à part (une vue animée sur le fil natif), posé sur le reste.
//
// play : un nombre qui augmente à chaque action (l'icône joue son geste) ; autoPlay : une fois à
// l'apparition, après `delay` ms (dans un menu qui s'ouvre, par exemple).

// away (envoi) : l'avion part et ne revient pas (posé par-dessus un autre bouton, il disparaît).
export type AnimatedIconProps = { size?: number; color?: string; strokeWidth?: number; play?: number; autoPlay?: boolean; delay?: number; accent?: string; away?: boolean };

function useTrigger(play: number | undefined, autoPlay: boolean | undefined, delay: number, run: (delay: number) => void) {
  const reduced = useReducedMotion();
  const first = useRef(true);
  useEffect(() => {
    if (reduced) return;
    if (first.current) {
      first.current = false;
      if (autoPlay) run(delay);
      return;
    }
    run(0);
    // Seul le changement de `play` relance le geste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
}

function Layer({ size, style, children }: { size: number; style?: object; children: ReactNode }) {
  return (
    <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {children}
      </Svg>
    </Reanimated.View>
  );
}

function useStroke(color: string | undefined, strokeWidth: number) {
  const colors = useColors();
  return { stroke: color ?? colors.text, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
}

// Une valeur qui va de 0 à 1 puis revient à 0 (aller-retour).
function bounceBack(value: SharedValue<number>, out: number, back: number, delay: number) {
  value.set(withDelay(delay, withSequence(timing(1, out), timing(0, back))));
}

// Envoyer : l'avion part en haut à droite, puis revient de l'autre côté.
export function SendIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0, away }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const flight = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => {
    flight.set(withDelay(wait, away ? timing(1, 220) : withSequence(timing(1, 140), timing(2, 0), timing(3, 160))));
  });
  const unit = size / 24;
  const style = useAnimatedStyle(() => {
    const step = flight.get();
    // 0 → 1 : part ; 1 → 2 : passe de l'autre côté sans se voir ; 2 → 3 : revient à sa place.
    const shift = step <= 1 ? step * 9 : step <= 2 ? -9 : (step - 3) * 9;
    const opacity = step <= 1 ? 1 - step : step <= 2 ? 0 : step - 2;
    return { opacity: step >= 3 ? 1 : opacity, transform: [{ translateX: shift * unit }, { translateY: -shift * unit }] };
  });
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size} style={style}>
        <Path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" {...line} />
        <Path d="m21.854 2.147-10.94 10.939" {...line} />
      </Layer>
    </View>
  );
}

// Vocal : deux petites ondes vertes s'allument de chaque côté du micro.
export function MicIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0, accent }: AnimatedIconProps) {
  const colors = useColors();
  const line = useStroke(color, strokeWidth);
  const waves = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(waves, 120, 380, wait));
  const style = useAnimatedStyle(() => ({ opacity: waves.get() }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Rect x={9} y={2} width={6} height={12} rx={3} {...line} />
        <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" {...line} />
      </Layer>
      <Layer size={size} style={style}>
        <Path d="M2 8v4M22 8v4" {...line} stroke={accent ?? colors.signatureStrong} />
      </Layer>
    </View>
  );
}

// Supprimer : le couvercle se soulève et revient.
export function TrashIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const lid = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(lid, 120, 180, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -3 * unit * lid.get() }, { rotate: `${-12 * lid.get()}deg` }],
  }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" {...line} />
      </Layer>
      <Layer size={size} style={[style, { transformOrigin: `${3 * unit}px ${6 * unit}px` }]}>
        <Path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" {...line} />
      </Layer>
    </View>
  );
}

const PIN_HEAD =
  'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z';

// Épingler : la tête de l'épingle s'enfonce de 3 points.
export function PinIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const push = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(push, 120, 180, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: 3 * unit * push.get() }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Path d="M12 17v5" {...line} />
      </Layer>
      <Layer size={size} style={style}>
        <Path d={PIN_HEAD} {...line} />
      </Layer>
    </View>
  );
}

// Demandes : le battant de la cloche oscille (gauche, droite, puis s'arrête).
export function BellIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const swing = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => {
    swing.set(withDelay(wait, withSequence(timing(-1.6, 70), timing(1.6, 90), timing(-0.8, 70), timing(0, 70))));
  });
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: swing.get() * unit }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" {...line} />
      </Layer>
      <Layer size={size} style={style}>
        <Path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" {...line} />
      </Layer>
    </View>
  );
}

// Menu : les trois points s'allument l'un après l'autre.
export function DotsIcon({ size = 24, color, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const colors = useColors();
  const fill = color ?? colors.text;
  const dots = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  useTrigger(play, autoPlay, delay, (wait) => dots.forEach((dot, index) => dot.set(withDelay(wait + index * 60, withSequence(timing(1, 90), timing(0, 150))))));
  const styles = dots.map((dot) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => ({ opacity: 1 - 0.7 * dot.get() })),
  );
  return (
    <View style={{ width: size, height: size }}>
      {[5, 12, 19].map((cy, index) => (
        <Layer key={cy} size={size} style={styles[index]}>
          <Circle cx={12} cy={cy} r={1.6} fill={fill} />
        </Layer>
      ))}
    </View>
  );
}

// Verrou : le voyant vert au cœur du cadenas s'allume.
export function LockIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0, accent }: AnimatedIconProps) {
  const colors = useColors();
  const line = useStroke(color, strokeWidth);
  const light = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(light, 120, 420, wait));
  const style = useAnimatedStyle(() => ({ opacity: light.get() }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Path d="M7 11V7a5 5 0 0 1 10 0v4" {...line} />
        <Rect x={5} y={11} width={14} height={10} rx={2} {...line} />
      </Layer>
      <Layer size={size} style={style}>
        <Circle cx={12} cy={16} r={1.6} fill={accent ?? colors.signatureStrong} />
      </Layer>
    </View>
  );
}

// Copier (planche « Icônes animées ») : la feuille de devant glisse de sa copie à sa place.
export function CopyIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const slide = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(slide, 120, 260, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -5 * unit * slide.get() }, { translateY: 5 * unit * slide.get() }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" {...line} />
      </Layer>
      <Layer size={size} style={style}>
        <Rect x={8} y={8} width={14} height={14} rx={2} ry={2} {...line} />
      </Layer>
    </View>
  );
}

// Photo (planche « Icônes animées ») : l'objectif se resserre comme un obturateur puis se rouvre, et un
// éclair lilas part du coin.
export function CameraIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0, accent }: AnimatedIconProps) {
  const colors = useColors();
  const line = useStroke(color, strokeWidth);
  const shutter = useSharedValue(0);
  const flash = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => {
    bounceBack(shutter, 140, 220, wait);
    flash.set(withDelay(wait + 80, withSequence(timing(1, 120), timing(0, 260))));
  });
  const unit = size / 24;
  const lens = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.6 * shutter.get() }], transformOrigin: `${12 * unit}px ${13 * unit}px` }));
  const glow = useAnimatedStyle(() => ({ opacity: flash.get(), transform: [{ scale: 0.6 + 0.6 * flash.get() }], transformOrigin: `${18 * unit}px ${6 * unit}px` }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" {...line} />
      </Layer>
      <Layer size={size} style={lens}>
        <Circle cx={12} cy={13} r={3} {...line} />
      </Layer>
      <Layer size={size} style={glow}>
        <Circle cx={18} cy={6} r={1.6} fill={accent ?? colors.signatureStrong} />
      </Layer>
    </View>
  );
}

// Appel : le combiné sonne (petit tremblement de rotation).
export function PhoneIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const ring = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => {
    ring.set(withDelay(wait, withSequence(timing(-12, 60), timing(12, 70), timing(-8, 60), timing(6, 60), timing(0, 60))));
  });
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${ring.get()}deg` }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size} style={style}>
        <Path
          d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"
          {...line}
        />
      </Layer>
    </View>
  );
}

// Vidéo : l'objectif s'avance d'un point puis revient.
export function VideoIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const lens = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(lens, 110, 150, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: lens.get() * 1.5 * unit }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size}>
        <Rect x={2} y={6} width={14} height={12} rx={2} {...line} />
      </Layer>
      <Layer size={size} style={style}>
        <Path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.89a.5.5 0 0 0-.76-.42L16 10.5" {...line} />
      </Layer>
    </View>
  );
}

// Recherche : la loupe balaie (un aller-retour penché), comme on cherche du regard.
export function SearchIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const sweep = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => {
    sweep.set(withDelay(wait, withSequence(timing(-1, 90), timing(1, 120), timing(0, 90))));
  });
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: sweep.get() * 2 * unit }, { rotate: `${sweep.get() * -10}deg` }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Layer size={size} style={style}>
        <Circle cx={11} cy={11} r={8} {...line} />
        <Path d="m21 21-4.3-4.3" {...line} />
      </Layer>
    </View>
  );
}

// Un dessin fixe et un calque qui bouge : la forme commune des icônes qui suivent.
function TwoLayers({ size, still, moving, style }: { size: number; still?: ReactNode; moving: ReactNode; style: object }) {
  return (
    <View style={{ width: size, height: size }}>
      {still ? <Layer size={size}>{still}</Layer> : null}
      <Layer size={size} style={style}>
        {moving}
      </Layer>
    </View>
  );
}

// Voir le profil : la tête se lève un instant.
export function UserRoundIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const nod = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(nod, 120, 160, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * unit * nod.get() }] }));
  return <TwoLayers size={size} still={<Path d="M20 21a8 8 0 0 0-16 0" {...line} />} moving={<Circle cx={12} cy={8} r={5} {...line} />} style={style} />;
}

// Éphémères : l'aiguille fait un tour.
export function TimerIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const turn = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => turn.set(withDelay(wait, withSequence(timing(1, 280), timing(0, 0)))));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 360}deg` }], transformOrigin: `${12 * unit}px ${14 * unit}px` }));
  return (
    <TwoLayers
      size={size}
      still={
        <>
          <Path d="M10 2h4" {...line} />
          <Circle cx={12} cy={14} r={8} {...line} />
        </>
      }
      moving={<Path d="M12 14l3-3" {...line} />}
      style={style}
    />
  );
}

// Médias, galerie : la photo du dessus glisse et revient sur la pile.
export function ImagesIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const slide = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(slide, 130, 170, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: 1.5 * unit * slide.get() }, { translateY: -1.5 * unit * slide.get() }] }));
  return (
    <TwoLayers
      size={size}
      still={<Path d="M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2" {...line} />}
      moving={
        <>
          <Rect x={8} y={2} width={14} height={14} rx={2} {...line} />
          <Path d="m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16" {...line} />
          <Circle cx={13} cy={7} r={1} fill={line.stroke} />
        </>
      }
      style={style}
    />
  );
}

// Répondre / transférer : la flèche part d'un pas dans son sens, puis revient.
function ArrowNudge({
  size,
  line,
  still,
  head,
  dir,
  play,
  autoPlay,
  delay,
}: {
  size: number;
  line: ReturnType<typeof useStroke>;
  still: string;
  head: string;
  dir: number;
  play?: number;
  autoPlay?: boolean;
  delay: number;
}) {
  const push = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(push, 110, 160, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: dir * 2.5 * unit * push.get() }] }));
  return <TwoLayers size={size} still={<Path d={still} {...line} />} moving={<Path d={head} {...line} />} style={style} />;
}
export function ReplyIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  return <ArrowNudge size={size} line={line} still="M20 18v-2a4 4 0 0 0-4-4H4" head="m9 17-5-5 5-5" dir={-1} play={play} autoPlay={autoPlay} delay={delay} />;
}
export function ForwardIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  return <ArrowNudge size={size} line={line} still="M4 18v-2a4 4 0 0 1 4-4h12" head="m15 17 5-5-5-5" dir={1} play={play} autoPlay={autoPlay} delay={delay} />;
}

// Modifier : le crayon griffonne (penche et revient).
export function PencilIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const scribble = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => scribble.set(withDelay(wait, withSequence(timing(1, 70), timing(-1, 90), timing(0, 80)))));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${scribble.get() * 10}deg` }], transformOrigin: `${3 * unit}px ${21 * unit}px` }));
  return (
    <TwoLayers
      size={size}
      moving={
        <>
          <Path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" {...line} />
          <Path d="m15 5 4 4" {...line} />
        </>
      }
      style={style}
    />
  );
}

// Enregistrer : la flèche descend dans le bac.
export function DownloadIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const drop = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(drop, 120, 170, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: 2.5 * unit * drop.get() }] }));
  return (
    <TwoLayers
      size={size}
      still={<Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" {...line} />}
      moving={
        <>
          <Path d="M12 15V3" {...line} />
          <Path d="m7 10 5 5 5-5" {...line} />
        </>
      }
      style={style}
    />
  );
}

// Désépingler : la barre se trace en travers de l'épingle.
export function PinOffIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const cut = useSharedValue(1);
  useTrigger(play, autoPlay, delay, (wait) => cut.set(withDelay(wait, withSequence(timing(0, 0), timing(1, 240)))));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ opacity: cut.get(), transform: [{ scale: cut.get() }], transformOrigin: `${2 * unit}px ${2 * unit}px` }));
  return (
    <TwoLayers
      size={size}
      still={
        <>
          <Path d="M12 17v5" {...line} />
          <Path d="M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89" {...line} />
          <Path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11" {...line} />
        </>
      }
      moving={<Path d="m2 2 20 20" {...line} />}
      style={style}
    />
  );
}

// Fichier : les lignes de texte s'écrivent (glissent de la gauche).
export function FileTextIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const write = useSharedValue(1);
  useTrigger(play, autoPlay, delay, (wait) => write.set(withDelay(wait, withSequence(timing(0, 0), timing(1, 260)))));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ opacity: write.get(), transform: [{ translateX: -3 * unit * (1 - write.get()) }] }));
  return (
    <TwoLayers
      size={size}
      still={
        <>
          <Path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" {...line} />
          <Path d="M14 2v5a1 1 0 0 0 1 1h5" {...line} />
        </>
      }
      moving={
        <>
          <Path d="M10 9H8" {...line} />
          <Path d="M16 13H8" {...line} />
          <Path d="M16 17H8" {...line} />
        </>
      }
      style={style}
    />
  );
}

// Position : l'épingle de carte saute et se repose.
export function MapPinIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const hop = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(hop, 120, 170, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -3 * unit * hop.get() }] }));
  return (
    <TwoLayers
      size={size}
      moving={
        <>
          <Path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" {...line} />
          <Circle cx={12} cy={10} r={3} {...line} />
        </>
      }
      style={style}
    />
  );
}

// Vue unique : l'œil cligne.
export function EyeIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const blink = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(blink, 90, 140, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 - 0.85 * blink.get() }], transformOrigin: `${12 * unit}px ${12 * unit}px` }));
  return (
    <TwoLayers
      size={size}
      moving={
        <>
          <Path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" {...line} />
          <Circle cx={12} cy={12} r={3} {...line} />
        </>
      }
      style={style}
    />
  );
}

// Stickers : le petit visage sourit plus grand.
export function StickerIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const smile = useSharedValue(0);
  useTrigger(play, autoPlay, delay, (wait) => bounceBack(smile, 120, 180, wait));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.25 * smile.get() }, { translateY: -1 * unit * smile.get() }], transformOrigin: `${12 * unit}px ${15 * unit}px` }));
  return (
    <TwoLayers
      size={size}
      still={
        <>
          <Path d="M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z" {...line} />
          <Path d="M15 3v5a1 1 0 0 0 1 1h5" {...line} />
        </>
      }
      moving={
        <>
          <Path d="M8 13h.01" {...line} />
          <Path d="M16 13h.01" {...line} />
          <Path d="M10 16s.8 1 2 1c1.3 0 2-1 2-1" {...line} />
        </>
      }
      style={style}
    />
  );
}

// Marquer comme lu : la deuxième coche arrive à côté de la première.
export function CheckCheckIcon({ size = 24, color, strokeWidth = 1.75, play, autoPlay, delay = 0 }: AnimatedIconProps) {
  const line = useStroke(color, strokeWidth);
  const second = useSharedValue(1);
  useTrigger(play, autoPlay, delay, (wait) => second.set(withDelay(wait, withSequence(timing(0, 0), timing(1, 220)))));
  const unit = size / 24;
  const style = useAnimatedStyle(() => ({ opacity: second.get(), transform: [{ translateX: -4 * unit * (1 - second.get()) }] }));
  return <TwoLayers size={size} still={<Path d="M18 6 7 17l-5-5" {...line} />} moving={<Path d="m22 10-7.5 7.5L13 16" {...line} />} style={style} />;
}
