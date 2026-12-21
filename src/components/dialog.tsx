import {
  ComponentType,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Reanimated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type EntryExitAnimationFunction,
} from "react-native-reanimated";
import { CircleAlert, CircleHelp, Info } from "lucide-react-native";

import { haptics } from "../haptics";
import { EASE, morph } from "../motion";
import { createStyles, fixed, spacing } from "../theme";
import { toneSolid, type Tone } from "../tones";
import { Draggable } from "./Draggable";
import { LiquidWindow } from "./LiquidWindow";
import { recentTouch } from "./touchPoint";
import { useNavigationBarHeight } from "./ui";

export type DialogButton = {
  label: string;
  onPress?: () => void;
  style?: "default" | "danger" | "cancel";
};

// icon : l'icône du haut (sinon une alerte si un bouton est destructeur, une information s'il n'y a qu'un
// bouton, une question pour un choix). tone : la couleur de l'action (sinon rouge si un bouton est destructeur,
// violet partout ailleurs).
export type DialogOptions = {
  icon?: ComponentType<{ size: number; color: string; strokeWidth: number }>;
  tone?: Tone;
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
export function showDialog(
  title: string,
  message?: string,
  buttons: DialogButton[] = [{ label: "OK" }],
  options: DialogOptions = {},
) {
  counter += 1;
  update({ title, message, buttons, options, id: counter });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function config(duration: number) {
  "worklet";
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

function rowIn(index: number): EntryExitAnimationFunction {
  return () => {
    "worklet";
    const run = (value: number) =>
      withDelay(60 + index * 30, withTiming(value, config(240)));
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 6 }] },
      animations: { opacity: run(1), transform: [{ translateY: run(0) }] },
    };
  };
}

function DialogBox({ dialog }: { dialog: Dialog }) {
  const styles = useStyles();
  const bottom = useNavigationBarHeight();
  const shown = useSharedValue(1);
  const [closing, setClosing] = useState(false);

  const cancel = dialog.buttons.find((button) => button.style === "cancel");
  const actions = dialog.buttons.filter((button) => button.style !== "cancel");
  const danger = actions.some((button) => button.style === "danger");
  // Plus de deux actions : une liste de choix, alignée à gauche.
  const choices = actions.length > 2;
  const Icon =
    dialog.options.icon ??
    (danger ? CircleAlert : actions.length <= 1 ? Info : CircleHelp);
  const tone = dialog.options.tone ?? (danger ? "rouge" : "violet");

  useEffect(() => {
    if (danger) haptics.action();
  }, [danger]);

  // Fermer : la carte et le voile s'effacent (150 ms), puis l'action choisie.
  const close = (after?: () => void) => {
    if (closing) return;
    setClosing(true);
    shown.set(withTiming(0, config(150)));
    setTimeout(() => {
      if (current?.id === dialog.id) update(null);
      after?.();
    }, 150);
  };
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));

  // La boîte sort du point touché (le bouton qui l'a ouverte) : petite et décalée vers lui, elle
  // grandit jusqu'à sa place, sans rebond. Tant qu'elle n'est pas mesurée, elle reste invisible.
  const still = useReducedMotion();
  const [origin] = useState(recentTouch);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const grow = useSharedValue(0);
  const placed = useSharedValue(0);
  const place = (event: LayoutChangeEvent) => {
    if (placed.get()) return;
    const { x, y, width, height } = event.nativeEvent.layout;
    fromX.set(origin.x - (x + width / 2));
    fromY.set(origin.y - (y + height / 2));
    placed.set(1);
    grow.set(still ? 1 : morph(1));
  };
  const pop = useAnimatedStyle(() => {
    const g = grow.get();
    return {
      opacity: placed.get() * Math.min(1, g * 2.5),
      transform: [
        { translateX: fromX.get() * (1 - g) },
        { translateY: fromY.get() * (1 - g) },
        { scale: 0.2 + 0.8 * g },
      ],
    };
  });

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => close(cancel?.onPress)}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <Reanimated.View style={[StyleSheet.absoluteFill, fade]}>
          <Reanimated.View
            entering={scrimIn}
            style={[StyleSheet.absoluteFill, styles.overlay]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => cancel && close(cancel.onPress)}
              accessibilityLabel={cancel?.label}
            />
          </Reanimated.View>
          <Reanimated.View
            onLayout={place}
            style={[styles.place, { bottom: bottom + 34 }, pop]}
          >
            <Draggable>
            <LiquidWindow
              tone={tone}
              icon={Icon}
              title={dialog.title}
              message={dialog.message}
            >
              <View style={styles.buttons}>
                {/* Une seule action en blanc plein : la première. Dans une liste de choix, aucune ne domine. */}
                {actions.map((button, index) => {
                  const solid = !choices && index === 0;
                  return (
                    <Reanimated.View key={button.label} entering={rowIn(index)}>
                      <Pressable
                        onPress={() => {
                          haptics.select();
                          close(button.onPress);
                        }}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.button,
                          solid ? styles.solid : styles.soft,
                          pressed && (solid ? styles.pressed : styles.softOn),
                        ]}
                      >
                        <Text
                          style={[
                            styles.label,
                            solid && { color: toneSolid(tone) },
                          ]}
                        >
                          {button.label}
                        </Text>
                      </Pressable>
                    </Reanimated.View>
                  );
                })}
              </View>
              {cancel && (
                <Pressable
                  onPress={() => close(cancel.onPress)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.cancel,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.label}>{cancel.label}</Text>
                </Pressable>
              )}
            </LiquidWindow>
            </Draggable>
          </Reanimated.View>
        </Reanimated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const scrimIn: EntryExitAnimationFunction = () => {
  "worklet";
  return {
    initialValues: { opacity: 0 },
    animations: { opacity: withTiming(1, config(220)) },
  };
};

export function DialogHost() {
  const dialog = useSyncExternalStore(subscribe, () => current);
  // La clé : une nouvelle boîte (ouverte depuis l'action d'une autre) rejoue son entrée.
  return dialog ? <DialogBox key={dialog.id} dialog={dialog} /> : null;
}

const useStyles = createStyles((colors) => ({
  overlay: {
    backgroundColor: colors.overlay,
  },
  place: {
    position: "absolute",
    left: 20,
    right: 20,
  },
  buttons: {
    gap: spacing.sm,
    marginTop: 20,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  solid: {
    backgroundColor: fixed.white,
  },
  soft: {
    backgroundColor: fixed.onLiquidSoft,
  },
  softOn: {
    backgroundColor: fixed.onLiquidPressed,
  },
  label: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
    color: fixed.white,
  },
  cancel: {
    height: 48,
    marginTop: 2,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.75,
  },
}));
