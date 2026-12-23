import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Reanimated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { describeMessage, type Message } from '../../chat/database';
import { arcIndex, arcOffsets } from '../../components/gestures/arc';
import { QuickReplies } from '../../components/gestures/QuickReplies';
import { useFollow } from '../../components/follow';
import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { Glyph } from '../../light/Glyph';
import { useUnits } from '../../light/page';
import { EdgeGlow, swapIn, ToneFill, TypingDots, usePress } from '../../light/parts';
import { spring } from '../../motion';
import { fixed, motion, textSheet } from '../../theme';
import { toneSolid } from '../../tones';

// Le dernier message sur l'accueil, de toi ou de l'autre : la même bulle dans les deux cas, qui ouvre la conversation. Dessous, la
// même barre que dans la conversation : tes réponses prêtes (ou « Écris à… ») et le bouton violet « Écrire », qui
// l'ouvre prête à écrire. Glisser la bulle vers la droite pour répondre, la maintenir pour réagir.
export const ARC_EMOJIS = ['❤️', '😂', '😮', '😢'] as const;
const ARC_POINTS = arcOffsets(ARC_EMOJIS.length);
const REPLY_AT = 96;
const AWAY = 480;
// Un appui long ne doit jamais ouvrir la conversation au lâcher : c'est l'arc de réactions qui le prend.
const HOLD_NOTHING = () => {};

type Props = {
  name: string;
  last: Message | null;
  time: string;
  unread: number;
  typing: boolean;
  onOpen: () => void;
  onWrite: () => void;
  onReply: () => void;
  onText: (text: string) => void;
  onHeart: () => void;
  onReact: (emoji: string) => void;
  // L'arc des réactions s'ouvre autour du doigt, par-dessus la page (place à l'écran).
  onArc: (arc: { x: number; y: number } | null, picked: number | null) => void;
};

export function LastMessage({ name, last, time, unread, typing, onOpen, onWrite, onReply, onText, onHeart, onReact, onArc }: Props) {
  const press = usePress();
  const follow = useFollow();
  const writePress = usePress();
  // Sur un écran étroit, le bouton garde son mot et perd son icône.
  const wide = useUnits().width >= 390;
  const answerable = !!last && last.mine === 0 && last.kind !== 'system' && last.kind !== 'wallpaper';

  // La bulle suit le doigt, une flèche grandit derrière ; passé le seuil, un tic, et au lâcher la conversation
  // s'ouvre prête à répondre.
  const swipe = useSharedValue(0);
  const armed = useSharedValue(false);
  const leaving = useSharedValue(false);
  const tick = () => haptics.tick();
  const replyNow = () => {
    onReply();
    // La bulle est partie à droite : elle revient à sa place une fois la conversation ouverte.
    setTimeout(() => swipe.set(0), 600);
  };
  const swipeGesture = usePanGesture({
    activeOffsetX: [-10000, 10],
    failOffsetY: [-20, 20],
    onUpdate: (event) => {
      'worklet';
      const distance = Math.max(0, event.translationX);
      swipe.set(distance);
      const reached = distance >= REPLY_AT;
      if (reached !== armed.get()) {
        armed.set(reached);
        if (reached) scheduleOnRN(tick);
      }
    },
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && (armed.get() || (event.velocityX > 800 && event.translationX > 40))) {
        leaving.set(true);
        swipe.set(
          withTiming(AWAY, { duration: 160 }, (finished) => {
            if (finished) scheduleOnRN(replyNow);
          }),
        );
      }
    },
    onFinalize: () => {
      'worklet';
      armed.set(false);
      if (leaving.get()) {
        leaving.set(false);
        return;
      }
      swipe.set(spring(0, 'souple', 0));
    },
  });
  const bubbleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: swipe.get() }] }));
  const arrowStyle = useAnimatedStyle(() => {
    const amount = interpolate(swipe.get(), [12, REPLY_AT], [0, 1], 'clamp');
    return { opacity: amount, transform: [{ scale: 0.4 + 0.6 * amount }] };
  });

  // Maintenir la bulle : les réactions sortent en arc ; le doigt glisse dessus sans se lever, lâcher l'envoie.
  const place = useRef<{ x: number; y: number } | null>(null);
  const picked = useRef<number | null>(null);
  const arcGesture = usePanGesture({
    activateAfterLongPress: 300,
    runOnJS: true,
    onActivate: (event) => {
      if (!answerable) return;
      haptics.action();
      place.current = { x: event.absoluteX, y: event.absoluteY };
      onArc(place.current, null);
    },
    onUpdate: (event) => {
      if (!place.current) return;
      const index = arcIndex(event.translationX, event.translationY, ARC_POINTS);
      if (index === picked.current) return;
      picked.current = index;
      onArc(place.current, index);
      if (index !== null) haptics.tick();
    },
    onDeactivate: (event) => {
      if (picked.current !== null && !event.canceled) {
        haptics.thud();
        onReact(ARC_EMOJIS[picked.current]);
      }
    },
    onFinalize: () => {
      place.current = null;
      picked.current = null;
      onArc(null, null);
    },
  });

  const text = last ? describeMessage(last) : t('nous.premierMessage');
  const when = last?.mine === 1 && !typing ? `${t('pense.toi')} · ${time}` : time;
  const at = !!time && (
    <Text style={[styles.time, unread > 0 && styles.fresh]} numberOfLines={2}>
      {unread > 0 ? `${t('nous.nouveaux', { n: unread })}\n${time}` : when}
    </Text>
  );
  return (
    <View>
      <Reanimated.View pointerEvents="none" style={[styles.arrow, arrowStyle]}>
        <Glyph name="back" color={fixed.light.lilac} />
      </Reanimated.View>
      <GestureDetector gesture={arcGesture}>
        <View collapsable={false} style={styles.line}>
          <GestureDetector gesture={swipeGesture}>
            <Reanimated.View style={[styles.holder, bubbleStyle, press.style]}>
              <Pressable
                onPress={onOpen}
                onLongPress={HOLD_NOTHING}
                delayLongPress={300}
                onPressIn={press.onPressIn}
                onPressOut={press.onPressOut}
                accessibilityRole="button"
                accessibilityLabel={`${t('nous.conversation')}. ${typing ? t('lumiere.ecritMessage') : text}`}
                style={styles.bubble}
              >
                <EdgeGlow width={26} corner={23} />
                {typing ? (
                  <TypingDots />
                ) : (
                  <Reanimated.Text key={last?.id ?? 'rien'} entering={motion.reduced ? undefined : swapIn} style={styles.text} numberOfLines={2}>
                    {text}
                  </Reanimated.Text>
                )}
              </Pressable>
            </Reanimated.View>
          </GestureDetector>
          {at}
        </View>
      </GestureDetector>
      <View style={styles.under}>
        <View style={styles.flex}>
          {answerable && last ? (
            <QuickReplies messageId={last.id} onText={onText} onHeart={onHeart} />
          ) : (
            <Pressable onPress={onWrite} accessible={false} style={styles.hintZone}>
              <Text style={styles.hint} numberOfLines={1}>
                {t('lumiere.ecrisA', { nom: name })}
              </Text>
            </Pressable>
          )}
        </View>
        <Reanimated.View {...follow.handlers} style={follow.style}>
          <Reanimated.View style={writePress.style}>
            <Pressable onPress={onWrite} onPressIn={writePress.onPressIn} onPressOut={writePress.onPressOut} accessibilityRole="button" accessibilityLabel={t('contact.ecrire')} style={styles.write}>
              <ToneFill tone="violet" seed={5} />
              {wide && <Glyph name="pencil" size={19} color={fixed.light.ink} />}
              <Text style={styles.writeText}>{t('contact.ecrire')}</Text>
            </Pressable>
          </Reanimated.View>
        </Reanimated.View>
      </View>
    </View>
  );
}

const styles = textSheet({
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 9 },
  holder: { flexShrink: 1 },
  bubble: { paddingVertical: 12, paddingHorizontal: 17, borderTopLeftRadius: 23, borderTopRightRadius: 23, borderBottomRightRadius: 23, borderBottomLeftRadius: 7, overflow: 'hidden', backgroundColor: fixed.light.raised },
  text: { fontSize: 18, lineHeight: 23, letterSpacing: -0.18, color: fixed.light.ink },
  time: { fontSize: 13, lineHeight: 17, marginBottom: 6, color: fixed.light.soft },
  fresh: { color: fixed.light.lilac, fontWeight: '600' },
  under: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, marginTop: 10, padding: 5, borderRadius: 28, backgroundColor: fixed.light.raised },
  hintZone: { height: 46, justifyContent: 'center', paddingLeft: 15 },
  hint: { fontSize: 16, color: fixed.light.soft },
  write: { height: 46, paddingHorizontal: 18, borderRadius: 23, overflow: 'hidden', backgroundColor: toneSolid('violet'), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  writeText: { fontSize: 15, fontWeight: '600', color: fixed.light.ink },
  arrow: { position: 'absolute', left: 4, top: 12 },
});
