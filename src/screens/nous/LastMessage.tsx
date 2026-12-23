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

// Le dernier message sur l'accueil : une vraie bulle, comme dans la conversation, qui l'ouvre. Dessous, tes
// réponses prêtes et le bouton violet « Écrire ». La glisser vers la droite pour répondre, la maintenir pour réagir.
export const ARC_EMOJIS = ['❤️', '😂', '😮', '😢'] as const;
const ARC_POINTS = arcOffsets(ARC_EMOJIS.length);
const REPLY_AT = 96;
const AWAY = 480;
// Un appui long ne doit jamais ouvrir la conversation au lâcher : c'est l'arc de réactions qui le prend.
const HOLD_NOTHING = () => {};

type Props = {
  last: Message | null;
  time: string;
  unread: number;
  typing: boolean;
  onOpen: () => void;
  onReply: () => void;
  onText: (text: string) => void;
  onHeart: () => void;
  onReact: (emoji: string) => void;
  // L'arc des réactions s'ouvre autour du doigt, par-dessus la page (place à l'écran).
  onArc: (arc: { x: number; y: number } | null, picked: number | null) => void;
};

export function LastMessage({ last, time, unread, typing, onOpen, onReply, onText, onHeart, onReact, onArc }: Props) {
  const press = usePress();
  const follow = useFollow();
  // Sur un écran étroit, le bouton garde son mot et perd son icône.
  const wide = useUnits().width >= 390;
  const mine = !!last && last.mine === 1 && !typing;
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
  const at = !!time && (
    <Text style={[styles.time, unread > 0 && styles.fresh]} numberOfLines={2}>
      {unread > 0 ? `${t('nous.nouveaux', { n: unread })}\n${time}` : time}
    </Text>
  );
  return (
    <View>
      <Reanimated.View pointerEvents="none" style={[styles.arrow, arrowStyle]}>
        <Glyph name="back" color={fixed.light.lilac} />
      </Reanimated.View>
      <GestureDetector gesture={arcGesture}>
        <View collapsable={false} style={[styles.line, mine && styles.lineMine]}>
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
                style={[styles.bubble, mine ? styles.mine : styles.hers]}
              >
                {!mine && <EdgeGlow width={26} corner={23} />}
                {typing ? (
                  <TypingDots />
                ) : (
                  <Reanimated.Text key={last?.id ?? 'rien'} entering={motion.reduced ? undefined : swapIn} style={[styles.text, mine && styles.textMine]} numberOfLines={2}>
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
        {answerable && last && <QuickReplies messageId={last.id} onText={onText} onHeart={onHeart} />}
        <Reanimated.View {...follow.handlers} style={[styles.flex, follow.style]}>
          <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t('contact.ecrire')} style={styles.write}>
            <ToneFill tone="violet" seed={5} />
            {(wide || !answerable) && <Glyph name="chat" size={20} color={fixed.light.ink} />}
            <Text style={styles.writeText}>{t('contact.ecrire')}</Text>
          </Pressable>
        </Reanimated.View>
      </View>
    </View>
  );
}

const styles = textSheet({
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 9 },
  lineMine: { flexDirection: 'row-reverse' },
  holder: { flexShrink: 1 },
  bubble: { paddingVertical: 12, paddingHorizontal: 17, borderTopLeftRadius: 23, borderTopRightRadius: 23, overflow: 'hidden' },
  hers: { borderBottomRightRadius: 23, borderBottomLeftRadius: 7, backgroundColor: fixed.light.raised },
  mine: { borderBottomLeftRadius: 23, borderBottomRightRadius: 7, backgroundColor: fixed.light.ink },
  text: { fontSize: 18, lineHeight: 23, letterSpacing: -0.18, color: fixed.light.ink },
  textMine: { color: fixed.light.onInk },
  time: { fontSize: 13, lineHeight: 17, marginBottom: 6, color: fixed.light.soft },
  fresh: { color: fixed.light.lilac, fontWeight: '600' },
  under: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  write: { height: 46, borderRadius: 23, overflow: 'hidden', backgroundColor: toneSolid('violet'), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  writeText: { fontSize: 15, fontWeight: '600', color: fixed.light.ink },
  arrow: { position: 'absolute', left: 4, top: 12 },
});
