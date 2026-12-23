import { useEffect } from 'react';
import { Pressable } from 'react-native';
import Reanimated, { interpolateColor, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { morph } from '../motion';
import { createStyles, fixed } from '../theme';

const TRAVEL = 20;

// L'interrupteur de la planche « Une seule lumière » : la boule glisse et la piste passe au violet, sans rebond.
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (value: boolean) => void; label: string }) {
  const styles = useStyles();
  const on = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    on.set(morph(value ? 1 : 0));
  }, [value, on]);

  const { switchOff, switchOn } = fixed.light;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.get(), [0, 1], [switchOff, switchOn]) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: on.get() * TRAVEL }] }));

  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} hitSlop={8}>
      <Reanimated.View style={[styles.track, track]}>
        <Reanimated.View style={[styles.thumb, thumb]} />
      </Reanimated.View>
    </Pressable>
  );
}

const useStyles = createStyles(() => ({
  track: {
    width: 50,
    height: 30,
    borderRadius: 15,
    padding: 3,
  },
  thumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: fixed.white,
  },
}));
