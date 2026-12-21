import { useRef } from 'react';
import { GestureResponderEvent } from 'react-native';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

// Planche « Interactions » (gestuelle iOS) : maintenu puis glissé, un bouton suit un peu le doigt en
// s'étirant dans sa direction, puis revient en rebondissant au lâcher. Le déplacement est freiné
// (au plus ~10 px, étirement au plus 9 %) : le bouton reste à sa place, il réagit seulement.
const START = 8;
const REACH = 120;
const MOVE = 10;
const STRETCH = 0.09;
const BACK = { damping: 11, stiffness: 260, mass: 0.7 };

export function useFollow() {
  const still = useReducedMotion();
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const origin = useRef({ x: 0, y: 0, on: false, moved: false }).current;

  const onTouchStart = (event: GestureResponderEvent) => {
    origin.x = event.nativeEvent.pageX;
    origin.y = event.nativeEvent.pageY;
    origin.on = true;
    origin.moved = false;
  };
  const onTouchMove = (event: GestureResponderEvent) => {
    if (!origin.on || still) return;
    const x = event.nativeEvent.pageX - origin.x;
    const y = event.nativeEvent.pageY - origin.y;
    if (!origin.moved && Math.hypot(x, y) < START) return;
    origin.moved = true;
    dx.set(x);
    dy.set(y);
  };
  const onTouchEnd = () => {
    origin.on = false;
    if (!origin.moved) return;
    dx.set(withSpring(0, BACK));
    dy.set(withSpring(0, BACK));
  };

  const style = useAnimatedStyle(() => {
    const x = dx.get();
    const y = dy.get();
    const d = Math.hypot(x, y);
    if (d < 0.5) return { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0rad' }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0rad' }] };
    const pull = 1 - Math.exp(-d / REACH);
    const k = (MOVE * pull) / Math.max(d, 1);
    const s = STRETCH * pull;
    const a = Math.atan2(y, x);
    return {
      transform: [{ translateX: x * k }, { translateY: y * k }, { rotate: `${a}rad` }, { scaleX: 1 + s }, { scaleY: 1 - s * 0.5 }, { rotate: `${-a}rad` }],
    };
  });

  return { style, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}
