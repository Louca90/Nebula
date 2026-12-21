import { useRef } from 'react';
import { GestureResponderEvent } from 'react-native';
import { useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { spring } from '../motion';

// Maintenu puis glissé, un bouton suit un peu le doigt (au plus 14 points) et revient à sa place au lâcher,
// sans se déformer ni rebondir. x et y : à ajouter à un style qui a déjà sa propre transformation.
const START = 8;
const REACH = 100;
const MOVE = 14;

export function useFollow() {
  const still = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const origin = useRef({ x: 0, y: 0, on: false, moved: false }).current;

  const onTouchStart = (event: GestureResponderEvent) => {
    origin.x = event.nativeEvent.pageX;
    origin.y = event.nativeEvent.pageY;
    origin.on = true;
    origin.moved = false;
  };
  const onTouchMove = (event: GestureResponderEvent) => {
    if (!origin.on || still) return;
    const dx = event.nativeEvent.pageX - origin.x;
    const dy = event.nativeEvent.pageY - origin.y;
    const distance = Math.hypot(dx, dy);
    if (!origin.moved && distance < START) return;
    origin.moved = true;
    const pull = (MOVE * (1 - Math.exp(-distance / REACH))) / Math.max(distance, 1);
    x.set(dx * pull);
    y.set(dy * pull);
  };
  const onTouchEnd = () => {
    origin.on = false;
    if (!origin.moved) return;
    x.set(spring(0, 'souple'));
    y.set(spring(0, 'souple'));
  };

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  return { x, y, style, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}
