import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Reanimated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { describeMessage, type Message } from '../../chat/database';
import { arcIndex, arcOffsets } from '../../components/gestures/arc';
import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { Glyph } from '../../light/Glyph';
import { EdgeGlow, swapIn, SwapText, TypingDots, usePress } from '../../light/parts';
import { spring } from '../../motion';
import { fixed, motion, textSheet } from '../../theme';

// Son dernier message sur l'accueil (planche « Une seule lumière ») : une vraie bulle, comme dans la
// conversation, avec tes réponses prêtes à droite. Les gestes d'avant restent : la glisser vers la droite pour
// répondre, la maintenir pour réagir.
export const ARC_EMOJIS = ['❤️', '😂', '😮', '😢'] as const;
const ARC_POINTS = arcOffsets(ARC_EMOJIS.length);
const REPLY_AT = 96;
const AWAY = 480;
const SENT_AFTER_MS = 700;
const BACK_AFTER_MS = 2200;
// Un appui long ne doit jamais ouvrir la conversation au lâcher : c'est l'arc de réactions qui le prend.
const HOLD_NOTHING = () => {};

type Reply = { id: string; text?: string };
const REPLIES: Reply[] = [{ id: 'arrive', text: t('nous.repJarrive') }, { id: 'moi', text: t('nous.repMoiAussi') }, { id: 'coeur' }];

function Replies({ messageId, onText, onHeart }: { messageId: string; onText: (text: string) => void; onHeart: () => void }) {
  const [step, setStep] = useState<{ id: string; done: boolean } | null>(null);
  useEffect(() => setStep(null), [messageId]);
  useEffect(() => {
    if (!step) return;
    const timer = setTimeout(() => setStep(step.done ? null : { ...step, done: true }), step.done ? BACK_AFTER_MS : SENT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [step]);
  if (step?.done) {
    return (
      <View style={styles.replies}>
        <SwapText text={t('lumiere.envoyeInstant')} style={styles.small} />
      </View>
    );
  }
  return (
    <View style={styles.replies}>
      {REPLIES.map((reply) => {
        const on = step?.id === reply.id;
        return (
          <Pressable
            key={reply.id}
            disabled={!!step}
            onPress={() => {
              haptics.thud();
              if (reply.text) onText(reply.text);
              else onHeart();
              setStep({ id: reply.id, done: false });
            }}
            accessibilityRole="button"
            accessibilityLabel={reply.text ?? t('lumiere.envoyerCoeur')}
          >
            <Reanimated.View style={[styles.reply, { backgroundColor: on ? fixed.light.ink : fixed.light.small, opacity: step && !on ? 0 : 1 }, fade]}>
              {reply.text ? <Text style={[styles.replyText, on && styles.replyOn]}>{reply.text}</Text> : <Glyph name="heart" color={on ? fixed.light.onInk : fixed.light.label} />}
            </Reanimated.View>
          </Pressable>
        );
      })}
    </View>
  );
}

const fade = { transitionProperty: ['backgroundColor', 'opacity'] as ('backgroundColor' | 'opacity')[], transitionDuration: '300ms' as const };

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
  return (
    <View>
      <Reanimated.View pointerEvents="none" style={[styles.arrow, arrowStyle]}>
        <Glyph name="back" color={fixed.light.lilac} />
      </Reanimated.View>
      <GestureDetector gesture={arcGesture}>
        <View collapsable={false} style={mine ? styles.right : styles.left}>
          <GestureDetector gesture={swipeGesture}>
            <Reanimated.View style={[bubbleStyle, press.style]}>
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
                  <Reanimated.Text key={last?.id ?? 'rien'} entering={motion.reduced ? undefined : swapIn} style={[styles.text, mine && styles.textMine]} numberOfLines={3}>
                    {text}
                  </Reanimated.Text>
                )}
              </Pressable>
            </Reanimated.View>
          </GestureDetector>
        </View>
      </GestureDetector>
      <View style={[styles.under, mine && styles.underMine]}>
        <Text style={[styles.small, !mine && styles.flex]} numberOfLines={1}>
          {unread > 0 && last ? `${t('nous.nouveaux', { n: unread })} · ${time}` : time}
        </Text>
        {answerable && last && <Replies messageId={last.id} onText={onText} onHeart={onHeart} />}
      </View>
    </View>
  );
}

const styles = textSheet({
  flex: { flex: 1 },
  left: { alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  bubble: { paddingVertical: 12, paddingHorizontal: 17, borderTopLeftRadius: 23, borderTopRightRadius: 23, overflow: 'hidden' },
  hers: { borderBottomRightRadius: 23, borderBottomLeftRadius: 7, backgroundColor: fixed.light.raised },
  mine: { borderBottomLeftRadius: 23, borderBottomRightRadius: 7, backgroundColor: fixed.light.ink },
  text: { fontSize: 18, lineHeight: 23.5, letterSpacing: -0.18, color: fixed.light.ink },
  textMine: { color: fixed.light.onInk },
  under: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 9, minHeight: 44 },
  underMine: { justifyContent: 'flex-end', minHeight: 20 },
  small: { fontSize: 13, color: fixed.light.soft, paddingLeft: 3 },
  arrow: { position: 'absolute', left: 4, top: 14 },
  replies: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 7, height: 44 },
  reply: { height: 44, minWidth: 48, paddingHorizontal: 13, borderRadius: 22, borderBottomRightRadius: 7, alignItems: 'center', justifyContent: 'center' },
  replyText: { fontSize: 15, fontWeight: '500', color: fixed.light.label },
  replyOn: { color: fixed.light.onInk },
});
