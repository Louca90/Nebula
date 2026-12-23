import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Reanimated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { describeMessage, type Message } from '../../chat/database';
import { arcIndex, arcOffsets } from '../../components/gestures/arc';
import { QuickReplies } from '../../components/gestures/QuickReplies';
import { haptics } from '../../haptics';
import { t } from '../../i18n';
import { Glyph } from '../../light/Glyph';
import { EdgeGlow, swapIn, ToneFill, TypingDots, usePress } from '../../light/parts';
import { spring } from '../../motion';
import { fixed, motion, textSheet } from '../../theme';
import { toneSolid } from '../../tones';

// La conversation sur l'accueil : son dernier message, et un bouton violet « Écrire » qui l'ouvre (toute la carte
// aussi). Les gestes d'avant restent : la glisser vers la droite pour répondre, la maintenir pour réagir.
export const ARC_EMOJIS = ['❤️', '😂', '😮', '😢'] as const;
const ARC_POINTS = arcOffsets(ARC_EMOJIS.length);
const CARD = 64;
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

export function ConversationCard({ last, time, unread, typing, onOpen, onReply, onText, onHeart, onReact, onArc }: Props) {
  const press = usePress();
  const answerable = !!last && last.mine === 0 && last.kind !== 'system' && last.kind !== 'wallpaper';

  // La carte suit le doigt, une flèche grandit derrière ; passé le seuil, un tic, et au lâcher la conversation
  // s'ouvre prête à répondre.
  const swipe = useSharedValue(0);
  const armed = useSharedValue(false);
  const leaving = useSharedValue(false);
  const tick = () => haptics.tick();
  const replyNow = () => {
    onReply();
    // La carte est partie à droite : elle revient à sa place une fois la conversation ouverte.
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
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: swipe.get() }] }));
  const arrowStyle = useAnimatedStyle(() => {
    const amount = interpolate(swipe.get(), [12, REPLY_AT], [0, 1], 'clamp');
    return { opacity: amount, transform: [{ scale: 0.4 + 0.6 * amount }] };
  });

  // Maintenir la carte : les réactions sortent en arc ; le doigt glisse dessus sans se lever, lâcher l'envoie.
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

  const text = last ? (last.mine === 1 ? t('lumiere.toiDit', { texte: describeMessage(last) }) : describeMessage(last)) : t('nous.premierMessage');
  return (
    <View>
      <Reanimated.View pointerEvents="none" style={[styles.arrow, arrowStyle]}>
        <Glyph name="back" color={fixed.light.lilac} />
      </Reanimated.View>
      <GestureDetector gesture={arcGesture}>
        <View collapsable={false}>
          <GestureDetector gesture={swipeGesture}>
            <Reanimated.View style={[cardStyle, press.style]}>
              <Pressable
                onPress={onOpen}
                onLongPress={HOLD_NOTHING}
                delayLongPress={300}
                onPressIn={press.onPressIn}
                onPressOut={press.onPressOut}
                accessibilityRole="button"
                accessibilityLabel={`${t('nous.conversation')}. ${typing ? t('lumiere.ecritMessage') : text}`}
                style={styles.card}
              >
                {/* De nouveaux messages : la lueur fait le tour du bord, à l'intérieur. */}
                {unread > 0 && <EdgeGlow width={22} corner={CARD / 2} />}
                <View style={styles.flex}>
                  {typing ? (
                    <TypingDots />
                  ) : (
                    <Reanimated.Text key={last?.id ?? 'rien'} entering={motion.reduced ? undefined : swapIn} style={styles.text} numberOfLines={1}>
                      {text}
                    </Reanimated.Text>
                  )}
                  {!!time && (
                    <Text style={[styles.time, unread > 0 && styles.fresh]} numberOfLines={1}>
                      {unread > 0 ? `${t('nous.nouveaux', { n: unread })} · ${time}` : time}
                    </Text>
                  )}
                </View>
                <View style={styles.open}>
                  <ToneFill tone="violet" seed={5} />
                  <Glyph name="chat" color={fixed.light.ink} />
                  <Text style={styles.openText}>{t('contact.ecrire')}</Text>
                </View>
              </Pressable>
            </Reanimated.View>
          </GestureDetector>
        </View>
      </GestureDetector>
      {answerable && last && <QuickReplies messageId={last.id} onText={onText} onHeart={onHeart} />}
    </View>
  );
}

const styles = textSheet({
  flex: { flex: 1, minWidth: 0 },
  card: { height: CARD, marginHorizontal: 12, paddingLeft: 20, paddingRight: 8, borderRadius: CARD / 2, overflow: 'hidden', backgroundColor: fixed.light.veil, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: fixed.light.ink },
  time: { marginTop: 2, fontSize: 13, lineHeight: 17, color: fixed.light.soft },
  fresh: { color: fixed.light.lilac, fontWeight: '600' },
  open: { height: CARD - 16, paddingHorizontal: 18, borderRadius: CARD / 2 - 8, overflow: 'hidden', backgroundColor: toneSolid('violet'), flexDirection: 'row', alignItems: 'center', gap: 8 },
  openText: { fontSize: 15, fontWeight: '600', color: fixed.light.ink },
  arrow: { position: 'absolute', left: 24, top: 21 },
});
