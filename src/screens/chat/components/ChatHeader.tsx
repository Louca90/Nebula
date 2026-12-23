import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { DURATION, EASE, timing } from '../../../motion';
import { Timer } from 'lucide-react-native';
import { DotsIcon, PhoneIcon } from '../../../components/AnimatedIcons';

import { getContactProfile } from '../../../chat/database';
import { Pear } from '../../../components/Pear';
import { chat } from '../../../chat/manager';
import { isSelf } from '../../../chat/self';
import { Avatar, Header, IconButton } from '../../../components/ui';
import { createStyles, fixed, motion, radius, spacing, useColors } from '../../../theme';
import { Glide } from '../../../light/page';
import { Face } from '../../../light/parts';
import { AttachScrim } from './AttachMenu';

import { ROUTE } from '../constants';
import type { Rect } from '../types';
import { ephemeralLabel } from '../format';
import { t } from '../../../i18n';

type Props = {
  contactKey: string;
  name: string;
  onBack: () => void;
  // Comme sur l'accueil : un appui ouvre son profil, un appui long le fait sortir de l'avatar (ProfilePeek, qui a
  // besoin de sa place à l'écran).
  onInfo: () => void;
  onPeek: (from: Rect) => void;
  // L'icône d'appel se sépare en deux gouttes, vocal et vidéo (CallDrop) : on donne sa place à l'écran.
  onCall: (rect: Rect) => void;
  // La goutte est ouverte : l'icône de l'en-tête s'efface derrière elle.
  callOpen?: boolean;
  // Le bouton « 3 points » ouvre le menu de la conversation (la recherche y est).
  onMenu: () => void;
  // Minuteur des messages éphémères (secondes), null si le mode est coupé. Un appui ouvre son réglage.
  ephemeral: number | null;
  onEphemeral: () => void;
  // Menu des pièces jointes ouvert : l'en-tête et la barre d'état passent sous le voile.
  dimmed?: boolean;
  onUndim?: () => void;
};

const AVATAR = 40;

// Le point « en ligne » au coin de l'avatar, en fondu.
function OnlineDot({ online }: { online: boolean }) {
  const styles = useStyles();
  const shown = useSharedValue(online ? 1 : 0);
  useEffect(() => {
    shown.set(timing(online ? 1 : 0, DURATION.small));
  }, [online, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ scale: 0.6 + 0.4 * shown.get() }] }));
  return <Reanimated.View pointerEvents="none" style={[styles.dot, style]} />;
}

export function ChatHeader({ contactKey, name, onBack, onInfo, onPeek, onCall, callOpen, onMenu, ephemeral, onEphemeral, dimmed, onUndim }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const photo = getContactProfile(contactKey).photo_uri;
  const [dots, setDots] = useState(0);
  const [ring, setRing] = useState(0);
  const callBox = useRef<ComponentRef<typeof View>>(null);
  const avatarBox = useRef<ComponentRef<typeof View>>(null);
  const { route, status } = chat.getLink(contactKey);
  const notes = isSelf(contactKey);
  // Mode éphémère : un fin liseré sous l'en-tête, qui apparaît et disparaît en fondu.
  const edge = useSharedValue(ephemeral ? 1 : 0);
  const edgeStyle = useAnimatedStyle(() => ({ opacity: edge.get() }));
  useEffect(() => {
    edge.set(withTiming(ephemeral ? 1 : 0, { duration: motion.small, easing: EASE }));
  }, [ephemeral, edge]);
  // Connexion en cours avec ce contact : la petite poire en pointillés tourne à côté du nom.
  const connecting = !notes && chat.isOnline() && !chat.isContactOnline(contactKey) && status === 'connecting';
  const onlineNow = chat.isOnline() && chat.isContactOnline(contactKey);
  const recordingNow = chat.isRecordingVoice(contactKey);
  const typingNow = chat.isTyping(contactKey) || recordingNow;
  const subtitle = notes
    ? t('notes.sousTitre')
    : recordingNow
    ? t('chat.enregistreVocal')
    : chat.isTyping(contactKey)
    ? t('chat.ecrit')
    : !chat.isOnline()
    ? t('chat.vousHorsLigne')
    : chat.isContactOnline(contactKey)
      ? route ? ROUTE[route] : t('chat.connecte')
      : t('chat.contactHorsLigne');

  return (
    <View style={styles.headerBar}>
      <Header
        title={name}
        subtitle={subtitle}
        onBack={onBack}
        subtitleColor={!notes && !typingNow && onlineNow ? colors.signatureStrong : undefined}
        avatar={
          <View ref={avatarBox} collapsable={false}>
            {notes ? (
              <Avatar uri={photo} size={AVATAR} notes />
            ) : (
              <Glide id="av">
                <Face uri={photo} name={name} size={AVATAR} />
              </Glide>
            )}
            {!notes && <OnlineDot online={onlineNow} />}
          </View>
        }
        onTitlePress={notes ? undefined : onInfo}
        onTitleLongPress={notes ? undefined : () => avatarBox.current?.measureInWindow((x, y, width, height) => onPeek({ x, y, width, height }))}
        titleAccessory={
          notes ? undefined : (
            <>
              {connecting && (
                <View accessible accessibilityLabel={t('chat.connexionEnCours')}>
                  <Pear height={16} color={colors.textMuted} state="searching" />
                </View>
              )}
              {!!ephemeral && (
                <Pressable onPress={onEphemeral} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ephemere.minuteur', { duree: ephemeralLabel(ephemeral) })} style={styles.timer}>
                  <Timer size={13} color={colors.text} strokeWidth={2} />
                  <Text style={styles.timerLabel}>{ephemeralLabel(ephemeral, true)}</Text>
                </Pressable>
              )}
            </>
          )
        }
        action={
          <View style={styles.headerActions}>
            {!notes && (
              <View ref={callBox} collapsable={false} style={callOpen && styles.hidden}>
                <IconButton
                  onPress={() => {
                    setRing((count) => count + 1);
                    callBox.current?.measureInWindow((x, y, width, height) => onCall({ x, y, width, height }));
                  }}
                  label={t('nous.appeler')}
                  hitSlop={4}
                  style={styles.round}
                >
                  <PhoneIcon size={21} color={colors.text} play={ring} />
                </IconButton>
              </View>
            )}
            {!notes && (
              <IconButton
                onPress={() => {
                  setDots((count) => count + 1);
                  onMenu();
                }}
                label={t('chat.plusOptions')}
                hitSlop={4}
                style={styles.round}
              >
                <DotsIcon size={22} color={colors.text} play={dots} />
              </IconButton>
            )}
          </View>
        }
      />
      <Reanimated.View pointerEvents="none" style={[styles.edge, edgeStyle]} />
      {dimmed && onUndim && <AttachScrim onClose={onUndim} style={styles.scrimUp} />}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  scrimUp: {
    top: -200,
  },
  // L'en-tête est posé à même la lumière, sans filet (planche « Une seule lumière »).
  headerBar: {
    backgroundColor: fixed.transparent,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: fixed.light.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.background,
    backgroundColor: colors.signatureStrong,
  },
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: colors.signatureStrong,
  },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.signature,
  },
  timerLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSignature,
  },
  hidden: {
    opacity: 0,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
}));
