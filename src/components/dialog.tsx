import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { haptics } from '../haptics';
import { FORCE, type Light, OUTER, pulse } from '../light/arcs';
import type { GlyphName } from '../light/Glyph';
import { LIGHT_EASE, useUnits } from '../light/page';
import { Idle, LightButton } from '../light/parts';
import { borrowLight } from '../light/store';
import { WindowCard } from '../light/WindowCard';
import { createStyles } from '../theme';
import type { Tone } from '../tones';
import { Draggable } from './Draggable';
import { useNavigationBarHeight } from './ui';

export type DialogButton = {
  label: string;
  onPress?: () => void;
  style?: 'default' | 'danger' | 'cancel';
};

// icon : l'icône du premier bouton (sinon une corbeille s'il est destructeur). tone : sa couleur (sinon rouge
// s'il est destructeur, violet partout ailleurs). above : ce qui flotte au-dessus de la fenêtre (le message
// à supprimer).
export type DialogOptions = {
  icon?: GlyphName;
  tone?: Tone;
  above?: ReactNode;
};

type Dialog = {
  title: string;
  message?: string;
  buttons: DialogButton[];
  options: DialogOptions;
  // Change à chaque nouvelle boîte : elle rejoue son entrée.
  id: number;
};

let current: Dialog | null = null;
let counter = 0;
const listeners = new Set<() => void>();

function update(next: Dialog | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

// Remplace la boîte de dialogue d'Android, partout dans l'app.
export function showDialog(title: string, message?: string, buttons: DialogButton[] = [{ label: 'OK' }], options: DialogOptions = {}) {
  counter += 1;
  update({ title, message, buttons, options, id: counter });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const IN_MS = 550;
const OUT_MS = 260;
// Supprimer : ce qui part se brouille en même temps que la fenêtre descend.
const DELETE_MS = 380;

function DialogBox({ dialog }: { dialog: Dialog }) {
  const styles = useStyles();
  const bottom = useNavigationBarHeight();
  const { tall } = useUnits();
  const scrim = useSharedValue(0);
  const enter = useSharedValue(0);
  const leave = useSharedValue(0);
  const erase = useSharedValue(0);
  const [closing, setClosing] = useState(false);

  const cancel = dialog.buttons.find((button) => button.style === 'cancel');
  const actions = dialog.buttons.filter((button) => button.style !== 'cancel');
  const danger = actions[0]?.style === 'danger';
  // Plus de deux actions : une liste de choix, aucune ne domine.
  const choices = actions.length > 2;
  const tone = dialog.options.tone ?? (danger ? 'rouge' : 'violet');

  useEffect(() => {
    if (danger) haptics.action();
    scrim.set(withTiming(1, { duration: 260, reduceMotion: ReduceMotion.System }));
    enter.set(withTiming(1, { duration: IN_MS, easing: LIGHT_EASE, reduceMotion: ReduceMotion.System }));
  }, [danger, enter, scrim]);

  // La lumière de la page descend derrière la fenêtre et passe au rouge.
  useEffect(() => (danger ? borrowLight(redLight(tall)) : undefined), [danger, tall]);

  // Fermer : la fenêtre descend en s'effaçant, puis l'action choisie.
  const close = (after?: () => void, deleting = false) => {
    if (closing) return;
    setClosing(true);
    const duration = deleting ? DELETE_MS : OUT_MS;
    const config = { duration, easing: Easing.in(Easing.quad), reduceMotion: ReduceMotion.System };
    leave.set(withTiming(1, config));
    scrim.set(withTiming(0, config));
    if (deleting) erase.set(withTiming(1, config));
    setTimeout(() => {
      if (current?.id === dialog.id) update(null);
      after?.();
    }, duration);
  };
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.get() }));
  const sheet = useAnimatedStyle(() => ({ opacity: enter.get() * (1 - leave.get()), transform: [{ translateY: 40 * (1 - enter.get()) + 60 * leave.get() }] }));
  const above = useAnimatedStyle(() => ({ opacity: enter.get() * (1 - leave.get()), filter: [{ blur: 10 * erase.get() }] }));

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close(cancel?.onPress)} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <Reanimated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => cancel && close(cancel.onPress)} accessibilityLabel={cancel?.label} />
        </Reanimated.View>
        <View pointerEvents="box-none" style={[styles.place, { paddingBottom: bottom + 10 }]}>
          {dialog.options.above && (
            <Reanimated.View pointerEvents="none" style={[styles.above, above]}>
              <Idle kind="float">{dialog.options.above}</Idle>
            </Reanimated.View>
          )}
          <Reanimated.View style={sheet}>
            <Draggable>
              <WindowCard title={dialog.title} message={dialog.message}>
                {actions.map((button, index) => {
                  const main = !choices && index === 0;
                  const deletes = button.style === 'danger';
                  return (
                    <LightButton
                      key={button.label}
                      onSheet
                      label={button.label}
                      color={main ? tone : choices && deletes ? 'rouge' : undefined}
                      icon={main ? (dialog.options.icon ?? (deletes ? 'trash' : undefined)) : undefined}
                      onPress={() => close(button.onPress, deletes)}
                    />
                  );
                })}
                {cancel && <LightButton onSheet label={cancel.label} onPress={() => close(cancel.onPress)} />}
              </WindowCard>
            </Draggable>
          </Reanimated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// Elle est vue à travers le voile : sa force est montée d'autant.
const redLight = (tall: number): Light => ({
  arc: [0.5, tall + 0.05, -90, 0.5, 0.26, 0.12, 0.9, 0.9],
  color: 'rouge',
  idle: [...pulse(OUTER, 0.33, 5), ...pulse(FORCE, 0.36, 5)],
});

export function DialogHost() {
  const dialog = useSyncExternalStore(subscribe, () => current);
  // La clé : une nouvelle boîte (ouverte depuis l'action d'une autre) rejoue son entrée.
  return dialog ? <DialogBox key={dialog.id} dialog={dialog} /> : null;
}

const useStyles = createStyles((colors) => ({
  scrim: {
    backgroundColor: colors.overlay,
  },
  place: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 10,
  },
  above: {
    paddingHorizontal: 10,
    marginBottom: 24,
  },
}));
