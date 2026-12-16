import { ComponentRef, RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { findNodeHandle, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Reanimated, { cancelAnimation, Easing, SharedValue, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { EASE, spring } from '../../../motion';
import { setIncognitoKeyboard } from '../../../../modules/pear-native';
import { Check, Smile } from 'lucide-react-native';

import { Message } from '../../../chat/database';
import { MAX_TEXT_LENGTH } from '../../../chat/manager';
import { IconButton, SEND_BUTTON, useNavigationBarHeight } from '../../../components/ui';
import { GrainOverlay } from '../../../components/nebula';
import { MicIcon, SendIcon } from '../../../components/AnimatedIcons';
import { createStyles, fixed, radius, spacing, useColors } from '../../../theme';

import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { useChatStyles } from '../styles';
import { ComposerModeCard } from './ComposerModeCard';
import { setSendOrigin } from '../sendOrigin';
import { RecordingRow } from './RecordingRow';
import { HoldRing } from './HoldRing';
import { AttachButton, AttachScrim, AttachSheet } from './AttachMenu';
import { PickedFile } from '../../../chat/manager';
import { useBackInterceptor } from '../../../navigation/backInterceptors';
import { t } from '../../../i18n';

type Props = {
  name: string;
  draft: string;
  onChangeDraft: (text: string) => void;
  replyingTo: Message | null;
  editing: Message | null;
  onCancelMode: () => void;
  onJump: (id: string) => void;
  onSend: () => void;
  // Appui long sur Envoyer : programmer le message.
  onSchedule: () => void;
  input: RefObject<ComponentRef<typeof TextInput> | null>;
  // Hauteur du clavier, suivie sur le fil de l'interface (useAnimatedKeyboard).
  keyboardHeight: SharedValue<number>;
  // Pièces jointes : le « + » ouvre le menu Joindre au-dessus de la saisie.
  attachOpen: boolean;
  onToggleAttach: () => void;
  onCloseAttach: () => void;
  onPhotos: () => void;
  onFile: () => void;
  onLocation?: () => void;
  onStickers?: () => void;
  onCamera?: () => void;
  onOnce?: () => void;
  // Photos récentes choisies dans le menu Joindre.
  onSendRecent: (files: PickedFile[]) => void;
  onVoiceRecorded: (uri: string, seconds: number, wave?: string) => Promise<boolean | void> | void;
  onVoiceTooShort: () => void;
  // Le micro enregistre (ou est en pause) : le contact voit « enregistre un vocal… ».
  onRecordingChange?: (recording: boolean) => void;
};

// La barre du bas : réponse ou modification en cours, pièce jointe, saisie, envoi et vocal.
export function Composer({
  name,
  draft,
  onChangeDraft,
  replyingTo,
  editing,
  onCancelMode,
  onJump,
  onSend,
  onSchedule,
  input,
  keyboardHeight,
  attachOpen,
  onToggleAttach,
  onCloseAttach,
  onPhotos,
  onFile,
  onLocation,
  onStickers,
  onCamera,
  onOnce,
  onSendRecent,
  onVoiceRecorded,
  onVoiceTooShort,
  onRecordingChange,
}: Props) {
  const styles = useStyles();
  const colors = useColors();
  const bottom = useNavigationBarHeight();
  const voice = useVoiceRecorder(onVoiceRecorded, onVoiceTooShort);
  const inputBox = useRef<ComponentRef<typeof View>>(null);
  // Les icônes jouent leur geste : l'avion part à chaque envoi, les ondes s'allument quand le micro est tenu.
  const [sent, setSent] = useState(0);
  const [holds, setHolds] = useState(0);
  useEffect(() => {
    if (voice.phase === 'recording') setHolds((count) => count + 1);
  }, [voice.phase]);
  const recordingVoice = voice.phase === 'recording' || voice.phase === 'paused';
  useEffect(() => {
    onRecordingChange?.(recordingVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul le passage enregistre/n'enregistre plus compte
  }, [recordingVoice]);
  useBackInterceptor(attachOpen, onCloseAttach);
  // Le micro grossit à peine quand on le touche.
  const { scale } = voice;
  const micStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  // Le champ « Message » s'efface et se resserre à gauche pendant le vocal, puis revient (180 ms après le micro).
  const field = useSharedValue(1);
  useEffect(() => {
    field.set(voice.phase === 'idle' ? withDelay(180, withTiming(1, { duration: 240, easing: EASE })) : withTiming(0, { duration: 200, easing: EASE }));
  }, [voice.phase, field]);
  const fieldStyle = useAnimatedStyle(() => ({ opacity: field.get(), transform: [{ scaleX: 0.92 + 0.08 * field.get() }], transformOrigin: 'left center' }));

  // Sous la saisie : la barre de navigation, que le clavier recouvre peu à peu en montant (sans saut à la
  // fin de son ouverture, quand l'événement JS arrivait).
  // Barre de saisie qui grandit (planche « Saisie ») : la pilule suit en douceur la hauteur du texte,
  // ses coins se resserrent un peu sur plusieurs lignes, et le « + » se replie en flèche pour laisser
  // la place au message. Un appui sur la flèche le déplie jusqu'à ce que le brouillon soit vidé.
  const [lines, setLines] = useState(1);
  const [unfolded, setUnfolded] = useState(false);
  useEffect(() => {
    if (!draft) setUnfolded(false);
  }, [draft]);
  const long = lines > 1 || draft.length > LONG_DRAFT || draft.includes('\n');
  const folded = long && !unfolded && !attachOpen;
  const boxHeight = useSharedValue(MIN_BOX);
  const boxStyle = useAnimatedStyle(() => ({ height: boxHeight.get() }));
  // Barre → bulle (planche « Envoyer ») : le message part du champ vers la conversation pendant que la
  // barre descend et s'efface ; une fois la bulle posée, la barre remonte avec un rebond.
  const away = useSharedValue(0);
  useEffect(() => {
    if (!sent) return;
    away.set(withSequence(withTiming(1, { duration: 250, easing: Easing.in(Easing.cubic) }), withDelay(BAR_BACK_MS - 250, spring(0, 'rebond'))));
  }, [sent, away]);
  const awayStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, away.get()), transform: [{ translateY: 90 * away.get() }] }));

  // Maintenir Envoyer pour programmer : un anneau lilas se remplit pendant le maintien.
  const hold = useSharedValue(0);
  const holdIn = () => {
    if (editing || !draft.trim()) return;
    hold.set(withDelay(HOLD_START_MS, withTiming(1, { duration: HOLD_MS - HOLD_START_MS, easing: Easing.linear })));
  };
  const holdOut = () => {
    cancelAnimation(hold);
    hold.set(withTiming(0, { duration: 150, easing: EASE }));
  };
  // Le bouton Envoyer disparaît sous le doigt à l'envoi (le micro reprend sa place) : l'anneau repart de zéro.
  const showSend = voice.phase === 'idle' && !!(draft.trim() || editing);
  useEffect(() => {
    cancelAnimation(hold);
    hold.set(0);
  }, [showSend, hold]);

  const bottomPad = useAnimatedStyle(() => ({ paddingBottom: spacing.sm + Math.max(0, bottom - keyboardHeight.get()) }));

  const mode = useMemo(
    () => (editing ? { kind: 'edit' as const, message: editing } : replyingTo ? { kind: 'reply' as const, message: replyingTo } : null),
    [editing, replyingTo],
  );

  return (
    <View style={styles.composerArea}>
      {/* Comble l'espace qui peut rester entre la saisie et le clavier (ou le bas de l'écran) : le fond d'écran n'y transparaît plus. */}
      <View pointerEvents="none" style={styles.composerUnderlay} />
      {/* Le voile du menu descend aussi derrière la saisie et jusqu'en bas de l'écran. */}
      {attachOpen && <AttachScrim onClose={onCloseAttach} style={styles.scrimDown} />}
      {attachOpen && <AttachSheet onPhotos={onPhotos} onFile={onFile} onLocation={onLocation} onStickers={onStickers} onCamera={onCamera} onOnce={onOnce} onSendRecent={onSendRecent} />}
      <ComposerModeCard mode={mode} name={name} onCancel={onCancelMode} onJump={onJump} />
      <Reanimated.View style={[styles.composer, bottomPad, awayStyle]}>
        {/* Le champ reste en place sous la barre du vocal : il s'efface (planche « Vocal ») au lieu de disparaître d'un coup. */}
        {(
          <Reanimated.View style={[styles.field, fieldStyle]} pointerEvents={voice.phase === 'idle' ? 'auto' : 'none'}>
            <AttachButton open={attachOpen} onToggle={onToggleAttach} folded={folded} onUnfold={() => setUnfolded(true)} />
            <Reanimated.View ref={inputBox} collapsable={false} style={[styles.inputBox, boxStyle]}>
            <TextInput
              ref={input}
              onLayout={(event) => {
                // Le champ prend sa hauteur naturelle (la pilule ne le contraint pas) : la pilule la suit.
                const height = event.nativeEvent.layout.height;
                setLines(height > MIN_BOX + 8 ? 2 : 1);
                boxHeight.set(spring(Math.min(MAX_BOX, Math.max(MIN_BOX, height)), 'doux'));
                const tag = findNodeHandle(input.current);
                if (tag) setIncognitoKeyboard(tag).catch(() => {});
              }}
              style={styles.input}
              value={draft}
              onChangeText={onChangeDraft}
              placeholder={t('chat.champMessage')}
              placeholderTextColor={colors.textMuted}
              maxLength={MAX_TEXT_LENGTH}
              multiline
            />
            {onStickers && (
              <IconButton onPress={onStickers} label={t('stickers.titre')} hitSlop={4} style={styles.emoji}>
                <Smile size={20} color={colors.textMuted} strokeWidth={1.75} />
              </IconButton>
            )}
            </Reanimated.View>
          </Reanimated.View>
        )}
        {voice.phase !== 'idle' ? (
          <>
            <View style={styles.attachSpace} />
            <View style={styles.voiceLayer}>
              <RecordingRow voice={voice} />
            </View>
          </>
        ) : (draft.trim() || editing) ? (
          <View>
          <HoldRing size={SEND_BUTTON} progress={hold} />
          <IconButton
            onPress={() => {
              // La bulle du message partira du champ de saisie (pas pour une modification).
              cancelAnimation(hold);
              hold.set(0);
              if (!editing) inputBox.current?.measureInWindow((x, y, width, height) => setSendOrigin({ x, y, width, height }));
              setSent((count) => count + 1);
              onSend();
            }}
            onLongPress={
              editing
                ? undefined
                : () => {
                    holdOut();
                    onSchedule();
                  }
            }
            delayLongPress={HOLD_MS}
            onPressIn={holdIn}
            onPressOut={holdOut}
            disabled={!draft.trim()}
            label={editing ? t('commun.enregistrer') : t('chat.envoyer')}
            hitSlop={0}
            variant="send"
            style={!draft.trim() && styles.sendDisabled}
          >
            {editing ? <Check size={20} color={fixed.onGrainButton} strokeWidth={2} /> : <SendIcon size={20} color={fixed.onGrainButton} strokeWidth={2} play={sent} />}
          </IconButton>
          </View>
        ) : (
          <Pressable onPress={voice.start} onPressIn={voice.pressIn} onPressOut={voice.pressOut}>
          <Reanimated.View
            accessibilityRole="button"
            accessibilityLabel={t('chat.enregistrerVocal')}
            style={[styles.send, micStyle]}
          >
            <GrainOverlay opacity={0.45} />
            <Reanimated.View style={styles.micLayer}>
              <MicIcon size={20} color={fixed.onGrainButton} strokeWidth={2} play={holds} />
            </Reanimated.View>
            {/* Le message vient de partir : l'avion s'envole par-dessus le micro qui a repris sa place. */}
            {sent > 0 && (
              <View key={sent} pointerEvents="none" style={styles.micLayer}>
                <SendIcon size={20} color={fixed.onGrainButton} strokeWidth={2} away autoPlay />
              </View>
            )}
          </Reanimated.View>
          </Pressable>
        )}
        {/* Menu ouvert : un appui sur le bouton d'envoi ou le micro referme seulement le menu. */}
        {attachOpen && <Pressable onPress={onCloseAttach} accessibilityLabel={t('commun.fermer')} style={styles.sendCover} />}
      </Reanimated.View>
    </View>
  );
}

// Brouillon « long » : le « + » se replie en flèche au-delà.
const LONG_DRAFT = 30;
const MIN_BOX = 46;
// La barre remonte une fois la bulle posée (vol de 640 ms, plus un instant).
const BAR_BACK_MS = 720;
const MAX_BOX = 120;
// Maintien d'Envoyer : l'anneau attend un instant (simple appui) puis se remplit jusqu'à la programmation.
const HOLD_START_MS = 120;
const HOLD_MS = 650;

const useLocalStyles = createStyles((colors) => ({
  // Nébula : la saisie est posée sur le fond à grain, sans bande opaque.
  composerArea: {
    backgroundColor: fixed.transparent,
  },
  scrimDown: {
    bottom: -400,
  },
  composerUnderlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '100%',
    height: 400,
    backgroundColor: fixed.transparent,
  },
  composerMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    backgroundColor: fixed.transparent,
  },
  composerModeTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  composerModeText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    backgroundColor: fixed.transparent,
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  attachSpace: {
    width: 44,
    height: 44,
  },
  // La barre du vocal se pose sur toute la ligne de saisie (52 de haut, centrée sur les 44 du champ).
  voiceLayer: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    top: spacing.sm - 4,
    height: 52,
    flexDirection: 'row',
  },
  sendCover: {
    position: 'absolute',
    right: spacing.md,
    top: spacing.sm,
    width: SEND_BUTTON,
    bottom: 0,
  },
  // Le champ et son bouton émojis, dans une même pilule.
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    minHeight: MIN_BOX,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: fixed.fieldSurface,
    borderWidth: 1,
    borderColor: fixed.glassEdge,
    boxShadow: `inset 0px 1px 0px ${fixed.fieldHighlight}`,
    paddingLeft: spacing.md,
    paddingRight: 4,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    paddingVertical: 11,
    fontSize: 16,
    color: colors.text,
  },
  emoji: {
    width: 36,
    height: 36,
    marginBottom: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceLockHint: {
    position: 'absolute',
    right: spacing.md,
    bottom: '100%',
    marginBottom: spacing.sm,
    width: 44,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    boxShadow: `0px 4px 16px ${colors.shadow}`,
    alignItems: 'center',
    gap: 2,
  },
  // Le micro, à la place d'Envoyer : même bouton lilas à grain (planche « .send »).
  send: {
    width: SEND_BUTTON,
    height: SEND_BUTTON,
    borderRadius: radius.full,
    overflow: 'hidden',
    backgroundColor: fixed.grainButton,
    boxShadow: `inset 0px 1px 0px ${fixed.white}, 0px 8px 24px ${fixed.sendShadow}`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    backgroundColor: colors.disabled,
  },
  micLayer: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micTrash: {
    backgroundColor: colors.danger,
  },
}));

const useStyles = () => useChatStyles(useLocalStyles());
