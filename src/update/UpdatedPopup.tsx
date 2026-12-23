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
  withTiming,
  type EntryExitAnimationFunction,
} from "react-native-reanimated";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { Pear } from "../components/Pear";
import { useNavigationBarHeight } from "../components/ui";
import { EASE, morph } from "../motion";
import { createStyles, fixed } from "../theme";
import { Draggable } from "../components/Draggable";
import { LightButton } from "../light/parts";
import { WindowCard } from "../light/WindowCard";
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
// La fenêtre arrive en grandissant un peu, sans rebond ; le texte suit, un peu après.
const cardIn: EntryExitAnimationFunction = () => {
  "worklet";
  return {
    initialValues: {
      opacity: 0,
      transform: [{ translateY: 40 }, { scale: 0.9 }],
    },
    animations: {
      opacity: withTiming(1, config(220)),
      transform: [
        { translateY: morph(0) },
        { scale: morph(1) },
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
// remplit, la version, ce qui change, puis OK, dans la fenêtre en pleine couleur. Le retour d'Android fait comme OK.
export function UpdatedPopup({
  info,
  onClose,
}: {
  info: UpdatedInfo;
  onClose: () => void;
}) {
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
        <Reanimated.View entering={cardIn} style={styles.card}>
          <Draggable>
          <WindowCard
            mark={
              <View style={styles.mark}>
                <Pear height={64} color={fixed.white} state="ripening" progress={ripe} />
              </View>
            }
            title={t("maj.aJour")}
            message={`${t("commun.version")} ${info.version}`}
          >
            {summary && (
              <Reanimated.View entering={textIn(200)} style={styles.summaryBox}>
                <ScrollView style={styles.summary}>
                  <Text style={styles.summaryText}>{summary}</Text>
                </ScrollView>
              </Reanimated.View>
            )}
            <LightButton onSheet color="violet" label="OK" onPress={onClose} />
            <LightButton
              onSheet
              label={t("maj.toutLeDetail")}
              onPress={() => Linking.openURL(info.pageUrl)}
            />
          </WindowCard>
          </Draggable>
        </Reanimated.View>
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
  card: { width: "100%", maxWidth: 420 },
  mark: { alignItems: "flex-start", marginBottom: 20 },
  summaryBox: { marginBottom: 8, paddingHorizontal: 4 },
  summary: { maxHeight: 300 },
  summaryText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
}));
