import { useEffect } from 'react';
import Reanimated, { Easing, useAnimatedProps, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';

import { motion } from '../theme';

// Les icônes de la planche « Une seule lumière », même dessin et même trait (24 × 24, trait de 1,7).
// move : la flèche du téléchargement descend un peu, le couvercle de la corbeille se soulève (alive).
type Part = { d: string; full?: boolean; move?: 'arrow' | 'lid' };
const GLYPHS = {
  heart: [{ d: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z' }],
  chat: [{ d: 'M4 5h16v11H10l-5 4v-4H4z' }],
  camera: [{ d: 'M6 7h12a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3z' }, { d: 'M8.8 13a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0z' }],
  pin: [{ d: 'M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z' }, { d: 'M9.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z' }],
  user: [{ d: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z' }, { d: 'M4 20c1-4 4-6 8-6s7 2 8 6' }],
  phone: [{ d: 'M6 3l3 5-2 2c1 3 4 6 7 7l2-2 5 3c0 2-2 3-3 3C10 21 3 14 3 6c0-1 1-3 3-3z' }],
  note: [{ d: 'M4 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z' }, { d: 'M14 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z' }, { d: 'M10 18V6l10-2v12' }],
  drop: [{ d: 'M12 4s6 6.5 6 10.5a6 6 0 0 1-12 0C6 10.5 12 4 12 4z' }],
  back: [{ d: 'M15 5l-7 7 7 7' }],
  go: [{ d: 'M10 7l5 5-5 5' }],
  bell: [{ d: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4' }],
  calendar: [{ d: 'M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-9a3 3 0 0 1 3 -3z' }, { d: 'M4 10h16M9 3v4M15 3v4' }],
  plus: [{ d: 'M12 5v14M5 12h14' }],
  close: [{ d: 'M6 6l12 12M18 6L6 18' }],
  check: [{ d: 'M5 13l5 5L20 7' }],
  send: [{ d: 'M12 19V5M6 11l6-6 6 6' }],
  trash: [{ d: 'M4 7h16M9 7V4h6v3', move: 'lid' }, { d: 'M6 7l1 13h10l1-13' }],
  down: [{ d: 'M12 4v11M7 11l5 5 5-5', move: 'arrow' }, { d: 'M5 20h14' }],
  out: [{ d: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9' }],
  mic: [{ d: 'M12 3h0a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3h-0a3 3 0 0 1 -3 -3v-5a3 3 0 0 1 3 -3z' }, { d: 'M5 11a7 7 0 0 0 14 0M12 18v3' }],
  volume: [{ d: 'M4 10v4h4l5 4V6l-5 4zM16.5 9a4.5 4.5 0 0 1 0 6' }],
  lock: [{ d: 'M8 11h8a3 3 0 0 1 3 3v3a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3v-3a3 3 0 0 1 3 -3z' }, { d: 'M8 11V8a4 4 0 0 1 8 0v3' }],
  clock: [{ d: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0z' }, { d: 'M12 7v5l3 2' }],
  moon: [{ d: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z' }],
  bolt: [{ d: 'M13 3L6 13h5l-1 8 7-10h-5z' }],
  turn: [{ d: 'M5 12a7 7 0 0 1 12-5l2 2M19 4v5h-5M19 12a7 7 0 0 1-12 5l-2-2M5 20v-5h5' }],
  play: [{ d: 'M8 5l11 7-11 7z', full: true }],
  map: [{ d: 'M4 6.5l5-2.5 6 2.5 5-2.5v13.5l-5 2.5-6-2.5-5 2.5z' }, { d: 'M9 4v13.5M15 6.5V20' }],
  hand: [{ d: 'M7 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12V8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7c-3 0-4.6-1.4-6-4l-2-3.8a1.5 1.5 0 0 1 2.6-1.5z' }],
  eye: [{ d: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z' }, { d: 'M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z' }],
  eyeOff: [{ d: 'M4 4l16 16M9.5 6.4A9.6 9.6 0 0 1 12 6c5.5 0 9 6 9 6a16 16 0 0 1-2.7 3.3M6.3 8A15.500 15.500 0 0 0 3 12s3.500 6 9 6a9.500 9.500 0 0 0 4-.9' }],
  pencil: [{ d: 'M5 19l1-4L16.5 4.5a2 2 0 0 1 3 3L9 18z' }, { d: 'M14.5 6.5l3 3' }],
  search: [{ d: 'M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0z' }, { d: 'M16 16l4 4' }],
} as const satisfies Record<string, readonly Part[]>;
export type GlyphName = keyof typeof GLYPHS;

const AnimatedG = Reanimated.createAnimatedComponent(G);
const SOFT = Easing.bezier(0.42, 0, 0.58, 1);

function Moving({ kind, children }: { kind: 'arrow' | 'lid'; children: React.ReactNode }) {
  const at = useSharedValue(0);
  useEffect(() => {
    if (motion.reduced) return;
    const go = (toValue: number, duration: number) => withTiming(toValue, { duration, easing: SOFT });
    // La planche : la flèche descend de 30 à 65 % de 3 s ; le couvercle se lève de 55 à 72 % de 5 s, tenu un instant.
    at.set(
      kind === 'arrow'
        ? withRepeat(withSequence(withDelay(900, go(1, 1050)), go(0, 1050)), -1)
        : withRepeat(withSequence(withDelay(2750, go(1, 850)), withDelay(500, go(0, 900))), -1),
    );
  }, [at, kind]);
  const props = useAnimatedProps(() => {
    const v = at.get();
    if (kind === 'arrow') return { matrix: [1, 0, 0, 1, 0, 2.6 * v] } as object;
    const angle = (13 * Math.PI * v) / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { matrix: [c, s, -s, c, 20 - c * 20 + s * 7, 7 - s * 20 - c * 7] } as object;
  });
  return <AnimatedG animatedProps={props}>{children}</AnimatedG>;
}

export function Glyph({ name, color, size = 21, stroke = 1.7, alive = false }: { name: GlyphName; color: string; size?: number; stroke?: number; alive?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      {(GLYPHS[name] as readonly Part[]).map((part) => {
        const path = <Path key={part.d} d={part.d} fill={part.full ? color : undefined} />;
        return part.move && alive ? (
          <Moving key={part.d} kind={part.move}>
            {path}
          </Moving>
        ) : (
          path
        );
      })}
    </Svg>
  );
}
