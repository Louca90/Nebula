import { ComponentType, Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { ReduceMotion, withDelay, withSpring, withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';

import { useInsets } from '../../../components/ui';
import { Stretchy } from '../../../components/Stretchy';
import type { AnimatedIconProps } from '../../../components/AnimatedIcons';
import { t } from '../../../i18n';
import { DURATION, EASE, exitFade, SPRING } from '../../../motion';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { createStyles, spacing, useColors } from '../../../theme';

export type ChatMenuItem = {
  icon: ComponentType<{ size: number; color: string; strokeWidth: number }>;
  // Une icône animée (planche Icônes) : elle joue son geste une fois, à l'ouverture du menu.
  animated?: ComponentType<AnimatedIconProps>;
  label: string;
  // À droite, en gris (réglage en cours : « 1 h », « Toutes »…).
  value?: string;
  danger?: boolean;
  // Un filet au-dessus (sépare les actions destructrices).
  separated?: boolean;
  onPress: () => void;
};

const MENU_WIDTH = 268;
const OPEN_MS = 220;
const ITEM_STEP = 22;
// Hauteur de l'en-tête de la conversation, sous lequel le menu s'ouvre.
const HEADER_HEIGHT = 56;

function config(duration: number) {
  'worklet';
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

// Le menu sort du bouton comme une goutte : petit et rond sous l'icône, il s'étire vers le bas puis en
// largeur (ressort doux), et ses lignes tombent l'une après l'autre.
const menuIn: EntryExitAnimationFunction = () => {
  'worklet';
  const soft = { ...SPRING.doux, mass: 1, reduceMotion: ReduceMotion.System };
  return {
    initialValues: { opacity: 0, transform: [{ scaleX: 0.18 }, { scaleY: 0.08 }] },
    animations: {
      opacity: withTiming(1, config(120)),
      transform: [{ scaleX: withDelay(40, withSpring(1, soft)) }, { scaleY: withSpring(1, soft) }],
    },
  };
};

// Les lignes tombent de 10 points, un peu plus petites, l'une après l'autre.
function itemIn(index: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    const run = (value: number) => withDelay(70 + index * ITEM_STEP, withTiming(value, config(OPEN_MS)));
    return { initialValues: { opacity: 0, transform: [{ translateY: -10 }, { scale: 0.96 }] }, animations: { opacity: run(1), transform: [{ translateY: run(0) }, { scale: run(1) }] } };
  };
}

const scrimIn: EntryExitAnimationFunction = () => {
  'worklet';
  return { initialValues: { opacity: 0 }, animations: { opacity: withTiming(1, config(200)) } };
};

// Le menu « 3 points » de la conversation : toutes ses actions, sans quitter l'écran. Un appui à côté
// ou le retour d'Android le referme ; choisir une action le referme d'abord.
// right : la distance au bord droit du bouton d'où il sort (le menu d'appel sort de l'icône téléphone).
export function ChatMenu({ items, onClose, right = spacing.md, width = MENU_WIDTH }: { items: ChatMenuItem[]; onClose: () => void; right?: number; width?: number }) {
  const colors = useColors();
  const styles = useStyles();
  const { top } = useInsets();
  useBackInterceptor(true, onClose);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Reanimated.View entering={scrimIn} exiting={exitFade(DURATION.small)} style={[StyleSheet.absoluteFill, styles.scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('commun.fermer')} />
      </Reanimated.View>
      {/* On peut tirer le menu : il s'étire vers le doigt et revient (Stretchy). */}
      <Stretchy style={[styles.place, { top: top + HEADER_HEIGHT, right, width }]}>
      <Reanimated.View entering={menuIn} exiting={exitFade(DURATION.small)} style={[styles.menu, { width, transformOrigin: `${width - 22}px 0px` }]} accessibilityRole="menu">
        {items.map((item, index) => {
          const color = item.danger ? colors.danger : colors.text;
          const Icon = item.icon;
          return (
            <Fragment key={item.label}>
              {item.separated && <View style={styles.separator} />}
              <Reanimated.View entering={itemIn(index)}>
                <Pressable
                  onPress={() => {
                    onClose();
                    item.onPress();
                  }}
                  accessibilityRole="menuitem"
                  accessibilityLabel={item.value ? `${item.label}, ${item.value}` : item.label}
                  style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
                >
                  {item.animated ? <item.animated size={19} color={color} strokeWidth={1.8} autoPlay delay={180 + index * ITEM_STEP} /> : <Icon size={19} color={color} strokeWidth={1.8} />}
                  <Text style={[styles.label, { color }]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  {!!item.value && <Text style={styles.value}>{item.value}</Text>}
                </Pressable>
              </Reanimated.View>
            </Fragment>
          );
        })}
      </Reanimated.View>
      </Stretchy>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  scrim: {
    backgroundColor: colors.overlay,
  },
  place: {
    position: 'absolute',
  },
  menu: {
    padding: 6,
    borderRadius: 22,
    backgroundColor: colors.elevated,
    boxShadow: `0px 18px 48px ${colors.shadow}`,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  itemPressed: {
    backgroundColor: colors.elevatedActive,
  },
  label: {
    flex: 1,
    fontSize: 15,
  },
  value: {
    fontSize: 12,
    color: colors.textMuted,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 5,
    marginHorizontal: 10,
    backgroundColor: colors.border,
  },
}));

