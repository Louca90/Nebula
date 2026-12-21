import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { spring, timing } from '../motion';
import { createStyles } from '../theme';

// La pastille qui colle (planche « Interactions ») : pendant qu'on fait défiler une liste, le titre de la
// partie affichée (date, mois, groupe) reste collé en haut, en petite pastille sur le fond élevé. Elle
// apparaît dès qu'on a quitté le haut et s'efface quand on y revient. top : sa place sous l'en-tête.
export function StickyPill({ label, visible, top = 8 }: { label: string; visible: boolean; top?: number }) {
  const styles = useStyles();
  const shown = useSharedValue(visible ? 1 : 0);
  useEffect(() => {
    shown.set(visible ? spring(1, 'vif') : timing(0, 160));
  }, [visible, shown]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, shown.get()), transform: [{ translateY: -10 * (1 - shown.get()) }, { scale: 0.92 + 0.08 * shown.get() }] }));
  return (
    <View pointerEvents="none" style={[styles.place, { top }]}>
      <Reanimated.View style={[styles.pill, style]} accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}>
        <Text style={styles.text} numberOfLines={1}>
          {label}
        </Text>
      </Reanimated.View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  place: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 5,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    boxShadow: `0px 6px 16px ${colors.shadow}`,
  },
  text: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text,
  },
}));
