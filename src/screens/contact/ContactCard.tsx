import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Reanimated, { useAnimatedStyle, useFrameCallback, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { AvatarViewer } from '../../components/AvatarViewer';
import { LilyMark } from '../../components/Lily';
import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { Glyph, type GlyphName } from '../../light/Glyph';
import { Glide, LIGHT_EASE, useInFront } from '../../light/page';
import { EdgeGlow, Face, fitSize, LightButton, SwapText, tight } from '../../light/parts';
import { fixed, motion, textSheet } from '../../theme';

// La carte de l'autre (planche « Une seule lumière ») : sa photo, son nom en grand, et ce qui se passe pour lui en
// ce moment. Elle penche doucement et suit le doigt ; la toucher la retourne sur votre code de vérification.
const L = fixed.light;
const RADIUS = 36;
const FLIP_MS = 900;
const FINGER_MS = 1400;
const PERSPECTIVE = 1000;

export type CardLine = { icon: GlyphName; text: string };

type Props = {
  k: number;
  width: number;
  name: string;
  photoUri: string | null | undefined;
  status: string;
  lines: CardLine[];
  code: string[];
  verified: boolean;
  onVerify: () => void;
  onHeart: () => void;
};

// Une face : visible sur sa moitié du demi-tour seulement. Elle ne dépasse donc jamais 90°, où Android
// ne sait plus dessiner une vue tournée.
function CardFace({ back, turn, tilt, shown, children }: { back?: boolean; turn: { get: () => number }; tilt: { get: () => { x: number; y: number } }; shown: boolean; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const at = turn.get() * 180 - (back ? 180 : 0);
    const { x, y } = tilt.get();
    const angle = at + x;
    return {
      opacity: Math.abs(angle) < 90 ? 1 : 0,
      transform: [{ perspective: PERSPECTIVE }, { rotateY: `${Math.max(-90, Math.min(90, angle))}deg` }, { rotateX: `${y}deg` }],
    };
  });
  return (
    <Reanimated.View pointerEvents={shown ? 'box-none' : 'none'} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} style={[styles.face, style]}>
      {children}
    </Reanimated.View>
  );
}

export function ContactCard({ k, width, name, photoUri, status, lines, code, verified, onVerify, onHeart }: Props) {
  const height = 376 * k;
  const inFront = useInFront();
  const [flipped, setFlipped] = useState(false);
  // Le dos n'est dessiné qu'une fois la carte retournée pour la première fois.
  const [seen, setSeen] = useState(false);
  const turn = useSharedValue(0);
  const tilt = useSharedValue({ x: 0, y: 0 });
  const finger = useSharedValue({ x: 0, y: 0 });
  const touching = useSharedValue(0);
  const clock = useSharedValue(0);

  // Au repos, elle se balance (9° en 8 s, 4° en 6,3 s) ; sous le doigt, elle se tourne vers lui.
  useFrameCallback(({ timeSincePreviousFrame }) => {
    if (!inFront || motion.reduced) return;
    const passed = Math.min(64, timeSincePreviousFrame ?? 16);
    const at = clock.get() + passed / 1000;
    clock.set(at);
    const on = touching.get() > 0;
    const wantX = on ? finger.get().x * 30 : 9 * Math.sin((at * 2 * Math.PI) / 8);
    const wantY = on ? -finger.get().y * 22 : 4 * Math.sin((at * 2 * Math.PI) / 6.3);
    const part = 1 - Math.pow(0.91, passed / 27);
    const now = tilt.get();
    tilt.set({ x: now.x + (wantX - now.x) * part, y: now.y + (wantY - now.y) * part });
  });

  const box = useRef<ComponentRef<typeof View>>(null);
  const place = useRef({ x: 0, y: 0 });
  // Un doigt qui a promené la carte ne la retourne pas en se levant.
  const drag = useRef({ x: 0, y: 0, moved: false });
  const follow = (event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    if (Math.hypot(pageX - drag.current.x, pageY - drag.current.y) > 12) drag.current.moved = true;
    finger.set({ x: (pageX - place.current.x) / width - 0.5, y: (pageY - place.current.y) / height - 0.5 });
    touching.set(1);
  };
  const start = (event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    drag.current = { x: pageX, y: pageY, moved: false };
    box.current?.measureInWindow((x, y) => {
      place.current = { x, y };
      finger.set({ x: (pageX - x) / width - 0.5, y: (pageY - y) / height - 0.5 });
      touching.set(1);
    });
  };
  const leave = () => touching.set(withDelay(FINGER_MS, withTiming(0, { duration: 0 })));

  const flip = () => {
    if (drag.current.moved) return;
    haptics.select();
    setSeen(true);
    const next = !flipped;
    setFlipped(next);
    turn.set(withTiming(next ? 1 : 0, { duration: motion.reduced ? 0 : FLIP_MS, easing: LIGHT_EASE }));
  };

  return (
    <View ref={box} collapsable={false} onTouchStart={start} onTouchMove={follow} onTouchEnd={leave} onTouchCancel={leave} style={{ height }}>
      <CardFace turn={turn} tilt={tilt} shown={!flipped}>
        <EdgeGlow width={84} corner={RADIUS} />
        <View pointerEvents="none" style={[styles.mark, { top: 44 * k, right: -46 * k }]}>
          <LilyMark height={240 * k} color={L.ink} />
        </View>
        <Pressable onPress={flip} accessibilityRole="button" accessibilityLabel={t('lumiere.retournerCarte', { nom: name })} style={StyleSheet.absoluteFill} />
        <View pointerEvents="box-none" style={styles.inside}>
          <View pointerEvents="box-none" style={styles.top}>
            <AvatarViewer photoUri={photoUri} label={t('contact.photoGrand')} name={name} onHeart={onHeart}>
              <Glide id="av">
                <Face uri={photoUri} name={name} size={100 * k} />
              </Glide>
            </AvatarViewer>
            <View style={styles.flex} />
            <SwapText text={status} style={styles.status} numberOfLines={2} />
          </View>
          <View style={styles.flex} pointerEvents="none" />
          <BigName name={name} k={k} width={width - 44} />
          {lines.map((line) => (
            <View key={line.icon} pointerEvents="none" style={styles.line}>
              <Glyph name={line.icon} size={18} color={L.label} />
              <SwapText text={line.text} style={styles.lineText} numberOfLines={1} />
            </View>
          ))}
        </View>
      </CardFace>

      <CardFace back turn={turn} tilt={tilt} shown={flipped}>
        {seen && <EdgeGlow width={60} corner={RADIUS} />}
        <Pressable onPress={flip} accessibilityRole="button" accessibilityLabel={t('lumiere.retournerCarte', { nom: name })} style={StyleSheet.absoluteFill} />
        <View pointerEvents="box-none" style={styles.inside}>
          <Text pointerEvents="none" style={styles.backTitle} accessibilityRole="header">
            {t('contact.codeVerification')}
          </Text>
          <View style={styles.flex} pointerEvents="none" />
          <View pointerEvents="none" style={styles.code} accessible accessibilityLabel={code.join(' ')}>
            {code.map((group, index) => (
              <Text key={index} style={[styles.group, { fontSize: 42 * k, lineHeight: 52 * k }]}>
                {group}
              </Text>
            ))}
          </View>
          <View style={styles.flex} pointerEvents="none" />
          <Text pointerEvents="none" style={styles.help}>
            {t('lumiere.codeAide')}
          </Text>
          {verified ? (
            <View pointerEvents="none" style={[styles.line, styles.verified]}>
              <Glyph name="check" size={18} color={L.label} />
              <Text style={styles.lineText}>{t('contact.verifie')}</Text>
            </View>
          ) : (
            <LightButton label={t('contact.codesIdentiques')} icon="check" color="vert" onPress={onVerify} style={styles.verify} />
          )}
        </View>
      </CardFace>
    </View>
  );
}

function BigName({ name, k, width }: { name: string; k: number; width: number }) {
  const size = fitSize(name, 84 * k, -0.065, width);
  return (
    <Text pointerEvents="none" style={[styles.name, { fontSize: size, lineHeight: size * 1.16, ...tight(size, -0.065) }]} numberOfLines={1}>
      {name}
    </Text>
  );
}

const styles = textSheet({
  flex: { flex: 1 },
  face: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: RADIUS, overflow: 'hidden', backgroundColor: L.surface },
  inside: { flex: 1, padding: 22 },
  mark: { position: 'absolute', opacity: 0.09 },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  status: { maxWidth: '45%', fontSize: 14, lineHeight: 19, color: L.label, textAlign: 'right' },
  name: { marginLeft: -4, marginBottom: 8, fontWeight: '500', color: L.ink },
  line: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 5 },
  lineText: { flexShrink: 1, fontSize: 16, lineHeight: 21, color: L.label },
  backTitle: { fontSize: 20, fontWeight: '600', color: L.ink },
  code: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  group: { width: '50%', fontWeight: '500', letterSpacing: 0.8, fontVariant: ['tabular-nums'], textAlign: 'center', color: L.ink },
  help: { fontSize: 15, lineHeight: 21, color: L.label },
  verified: { marginTop: 14 },
  verify: { marginTop: 14 },
});
