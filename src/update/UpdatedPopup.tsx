import { useEffect, useState } from "react";
import {
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Reanimated, {
  ReduceMotion,
  withDelay,
  withSpring,
  withTiming,
  type EntryExitAnimationFunction,
} from "react-native-reanimated";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { Pear } from "../components/Pear";
import { Stretchy } from "../components/Stretchy";
import { useNavigationBarHeight } from "../components/ui";
import { EASE } from "../motion";
import { createStyles, fixed, spacing, useColors } from "../theme";
import { Backdrop, GrainButton } from "../components/nebula";
import { fetchSummary, UpdatedInfo } from "./updated";
import { t } from "../i18n";

function config(duration: number) {
  "worklet";
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

const scrimIn: EntryExitAnimationFunction = () => {
  "worklet";
  return {
    initialValues: { opacity: 0 },
    animations: { opacity: withTiming(1, config(220)) },
  };
};
// La carte jaillit en rebondissant (de 0,5 à 1, planche « Interactions ») ; le texte suit, un peu après.
const POP = {
  damping: 13,
  stiffness: 170,
  mass: 0.8,
  reduceMotion: ReduceMotion.System,
};
const cardIn: EntryExitAnimationFunction = () => {
  "worklet";
  return {
    initialValues: {
      opacity: 0,
      transform: [{ translateY: 40 }, { scale: 0.5 }],
    },
    animations: {
      opacity: withTiming(1, config(220)),
      transform: [
        { translateY: withSpring(0, POP) },
        { scale: withSpring(1, POP) },
      ],
    },
  };
};
function textIn(delay: number): EntryExitAnimationFunction {
  return () => {
    "worklet";
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 8 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, config(260))),
        transform: [
          { translateY: withDelay(delay, withTiming(0, config(260))) },
        ],
      },
    };
  };
}

// Une fois, au premier lancement après une mise à jour (planche « Toasts et mise à jour ») : la poire se
// remplit, la version en vert, ce qui change, puis OK. Le retour d'Android fait comme OK.
export function UpdatedPopup({
  info,
  onClose,
}: {
  info: UpdatedInfo;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const bottom = useNavigationBarHeight();
  const [summary, setSummary] = useState(info.summary);
  const [ripe, setRipe] = useState(0);

  useEffect(() => {
    if (info.summary === null) fetchSummary().then(setSummary);
    const timer = setTimeout(() => setRipe(1), 200);
    return () => clearTimeout(timer);
  }, [info.summary]);

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Reanimated.View
        entering={scrimIn}
        style={[StyleSheet.absoluteFill, styles.scrim]}
      />
      <GestureHandlerRootView
        style={[styles.center, { paddingBottom: bottom }]}
      >
        <Stretchy style={styles.stretch}>
          <Reanimated.View
            entering={cardIn}
            style={styles.card}
            accessibilityViewIsModal
          >
            {/* Nébula : le fond Améthyste à grain de la planche « Nouveautés ». */}
            <Backdrop kind="amethyste" />
            <Pear
              height={82}
              color={colors.text}
              state="ripening"
              progress={ripe}
            />
            <Reanimated.Text entering={textIn(160)} style={styles.kicker}>
              {`${t("commun.version")} ${info.version}`.toUpperCase()}
            </Reanimated.Text>
            <Reanimated.Text entering={textIn(200)} style={styles.title}>
              {t("maj.aJour")}
            </Reanimated.Text>
            {summary && (
              <Reanimated.View entering={textIn(240)} style={styles.summaryBox}>
                <ScrollView style={styles.summary}>
                  <Text style={styles.summaryText}>{summary}</Text>
                </ScrollView>
              </Reanimated.View>
            )}
            <View style={styles.buttons}>
              <GrainButton variant="liquid" label="OK" onPress={onClose} />
              <GrainButton
                label={t("maj.detailGithub")}
                variant="smoke"
                onPress={() => Linking.openURL(info.pageUrl)}
              />
            </View>
          </Reanimated.View>
        </Stretchy>
      </GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = createStyles((colors) => ({
  scrim: { backgroundColor: colors.overlay },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  stretch: { width: "100%", alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
    gap: 10,
    paddingTop: 28,
    paddingHorizontal: 22,
    paddingBottom: 14,
    borderRadius: 30,
    overflow: "hidden",
    backgroundColor: colors.elevated,
  },
  kicker: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.8,
    color: fixed.cardTextSoft,
  },
  title: {
    fontSize: 21,
    fontWeight: "700",
    textAlign: "center",
    color: colors.text,
  },
  summaryBox: { alignSelf: "stretch" },
  summary: { maxHeight: 300 },
  summaryText: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    color: fixed.cardTextSoft,
  },
  buttons: { alignSelf: "stretch", gap: spacing.sm, marginTop: 12 },
}));
