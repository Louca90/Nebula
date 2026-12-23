import { ComponentType, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { PressGlow, usePressLight } from '../components/pressLight';
import { AppState, Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Reanimated, { cancelAnimation, FadeIn, FadeOut, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { BluetoothConnected, ChevronDown, Headphones, Mic, MicOff, Phone, PhoneOff, Smartphone, SwitchCamera, Video, VideoOff, Volume2, LucideIcon, ScreenShare, ScreenShareOff } from 'lucide-react-native';
import { RTCView } from 'react-native-webrtc';
import { StatusBar } from 'expo-status-bar';

import { chat, CallEnd, CallState } from '../chat/manager';
import { getContactProfile } from '../chat/database';
import { formatCallDuration } from '../chat/callText';
import { Avatar, useInsets, usePressFeedback } from '../components/ui';
import { Sheet, SheetChoice } from '../components/Sheet';
import { showDialog } from '../components/dialog';
import type { CallOutput, CallOutputType } from '../../modules/pear-native';
import { useBackInterceptor } from '../navigation/backInterceptors';
import { DURATION, EASE, enterUp, timing } from '../motion';
import { createStyles, fixed, radius, spacing, useColors } from '../theme';
import { t, TextKey } from '../i18n';
import { addPipListener } from '../../modules/pear-native';
import { PearChronometer, PearVideoView } from '../../modules/pear-native/video';
import { SnapDraggable } from './call/SnapDraggable';
import { AnswerPull } from './call/AnswerPull';
import { ZoomableShare } from './call/ZoomableShare';
import { getDisplayName } from '../chat/displayName';
import { CoverBackdrop } from '../components/PageBackdrop';
import { usePageBackdrop } from '../couple/backdrop';
import { CURVE, FORCE, OUTER, pulse, ring, running, withVoice, Y, type Light } from '../light/arcs';
import { LightView } from '../light/LightView';
import { useUnits } from '../light/page';
import { Face, SwapText, ToneFill } from '../light/parts';
import { useFollow } from '../components/follow';
import { GrainButton } from '../components/nebula';
import { haptics } from '../haptics';
import { toneSolid } from '../tones';

// L'écran d'un appel (vague 5), par-dessus tout le reste, même l'écran de verrouillage de Pear.
// Audio : la photo au centre d'un anneau de lumière qui suit sa voix.
// Vidéo : l'image du contact en plein écran, la nôtre en vignette. On peut réduire l'appel en une
// pastille en haut de l'écran pour continuer à utiliser Pear.

const END_TEXT: Record<CallEnd, TextKey> = {
  hungUp: 'appel.termine',
  remoteHungUp: 'appel.termine',
  failed: 'appel.termine',
  declined: 'appel.refuse',
  busy: 'appel.occupe',
  noAnswer: 'appel.pasDeReponse',
  network: 'appel.reseau',
  unreachable: 'appel.injoignable',
  dropped: 'appel.coupe',
  missed: 'appel.manque',
  permission: 'appel.autorisationMicro',
};

const useCall = () => useSyncExternalStore(chat.subscribeCall, chat.getCall);

// Pear est-il dans la fenêtre flottante d'Android (on a quitté l'app pendant l'appel) ?
function usePip() {
  const [pip, setPip] = useState(false);
  // Chaque événement de la fenêtre flottante force un redessin, même si l'état n'a pas changé.
  const [, redraw] = useState(0);
  const { width } = useWindowDimensions();
  useEffect(() => {
    const subscription = addPipListener((active) => {
      setPip(active);
      redraw((count) => count + 1);
    });
    return () => subscription.remove();
  }, []);
  return pip || width < 300;
}

export function CallLayer({ nameOf }: { nameOf: (contact: string) => string }) {
  const call = useCall();
  const pip = usePip();
  const [minimized, setMinimized] = useState(false);
  const callId = call?.id;
  useEffect(() => setMinimized(false), [callId]);
  // Un appel qui arrive, ou qui se termine, revient toujours en plein écran.
  const forceFull = call?.phase === 'incoming' || call?.phase === 'ended';
  const full = !!call && (!minimized || forceFull);
  useBackInterceptor(full && call?.phase !== 'incoming', () => setMinimized(true));
  if (!call) return null;
  const name = getDisplayName(call.contact, nameOf(call.contact));
  // Fenêtre flottante : seulement l'image du contact (ou la nôtre), ou sa photo, son nom et la durée.
  if (pip) return <CallPip call={call} name={name} />;
  return full ? (
    <Reanimated.View key="full" entering={FadeIn.duration(DURATION.screen).easing(EASE)} exiting={FadeOut.duration(DURATION.screen).easing(EASE)} style={StyleSheet.absoluteFill}>
      <CallFull call={call} name={name} onMinimize={() => setMinimized(true)} />
    </Reanimated.View>
  ) : (
    <CallPill
      call={call}
      name={name}
      onPress={() => {
        // L'appel revient en plein écran : le clavier d'une conversation se ferme.
        Keyboard.dismiss();
        setMinimized(false);
      }}
    />
  );
}

function statusText(call: CallState) {
  if (call.phase === 'ended') return t(call.end ? END_TEXT[call.end] : 'appel.termine');
  if (call.phase === 'incoming') return t(call.video ? 'appel.entrantVideo' : 'appel.entrantAudio');
  if (call.phase === 'calling') return t('appel.appel');
  if (call.phase === 'ringing') return t('appel.sonne');
  if (call.phase === 'connecting') return t('appel.connexion');
  if (call.reconnecting) return t('appel.reconnexion');
  return null;
}

// Le chronomètre de l'appel, redessiné seul chaque seconde.
// La durée : toujours « maintenant moins le départ », jamais un compteur qui additionne, sur l'horloge
// monotone. Un seul minuteur lié à l'affichage ; il recalcule aussi au retour au premier plan.
function Chrono({ call, style }: { call: CallState; style: object }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((count) => count + 1), 1000);
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && tick((count) => count + 1));
    return () => {
      clearInterval(id);
      subscription.remove();
    };
  }, []);
  const elapsed = call.startedMono !== null ? performance.now() - call.startedMono : Date.now() - (call.startedAt ?? Date.now());
  return <Text style={[style, { fontVariant: ['tabular-nums'] }]}>{formatCallDuration(Math.max(0, Math.floor(elapsed / 1000)))}</Text>;
}

const OUTPUT_ICONS: Record<CallOutputType, LucideIcon> = {
  earpiece: Smartphone,
  speaker: Volume2,
  bluetooth: BluetoothConnected,
  wired: Headphones,
  usb: Headphones,
};

// Le nom affiché pour une sortie : le vrai nom de l'appareil Bluetooth s'il est connu, sinon son type.
function outputLabel(output: CallOutput) {
  if (output.name) return output.name;
  const key = { earpiece: 'appel.ecouteurTel', speaker: 'appel.hautParleur', bluetooth: 'appel.bluetooth', wired: 'appel.casqueFilaire', usb: 'appel.casqueUsb' }[output.type];
  return t(key as TextKey);
}

function OutputSheet({ outputs, onClose }: { outputs: CallOutput[]; onClose: () => void }) {
  const colors = useColors();
  return (
    <Sheet title={t('appel.sortie')} onClose={onClose}>
      {(close) => (
        <View style={{ gap: 8 }}>
          {outputs.map((output, index) => {
            const Icon = OUTPUT_ICONS[output.type];
            return (
              <SheetChoice
                key={output.id}
                index={index}
                label={outputLabel(output)}
                selected={output.active}
                left={<Icon size={20} color={colors.text} strokeWidth={1.75} />}
                onPress={() => {
                  chat.chooseOutput(output.id);
                  close();
                }}
              />
            );
          })}
        </View>
      )}
    </Sheet>
  );
}

function CallFull({ call, name, onMinimize }: { call: CallState; name: string; onMinimize: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { top, bottom } = useInsets();
  const photo = getContactProfile(call.contact).photo_uri;
  const showRemote = call.phase === 'active' && call.remoteCamera && !!call.remoteUrl && !call.reconnecting;
  const showLocal = call.cameraOn && !!call.localUrl;
  const onVideo = showRemote || showLocal;
  const ended = call.phase === 'ended';
  const background = usePageBackdrop('appel');
  const voice = useVoice(call.phase === 'active' && !onVideo && !call.reconnecting);
  const { tall, k, width } = useUnits();
  const status = statusText(call);
  const textColor = onVideo ? colors.onMedia : colors.text;
  const mutedColor = onVideo ? colors.onDarkMuted : colors.textMuted;
  // La sortie audio : l'icône suit la sortie ACTIVE ; avec plus de deux sorties, un appui ouvre la liste.
  const [outputsOpen, setOutputsOpen] = useState(false);
  // Une courte explication avant la fenêtre d'Android, qui redemande le consentement à chaque partage.
  const askShare = () =>
    showDialog(t('appel.partagerTitre'), t('appel.partagerAide'), [
      { label: t('appel.partager'), onPress: () => chat.toggleShare() },
      { label: t('commun.annuler'), style: 'cancel' },
    ]);
  // Un appui au milieu masque les commandes (pour mieux voir la vidéo ou l'écran partagé), un autre les remet.
  const [chromeHidden, setChromeHidden] = useState(false);
  const canHide = call.phase === 'active';
  useEffect(() => {
    if (!canHide) setChromeHidden(false);
  }, [canHide]);
  const toggleChrome = () => canHide && setChromeHidden((hidden) => !hidden);
  const chrome = useSharedValue(1);
  useEffect(() => {
    chrome.set(timing(chromeHidden ? 0 : 1, DURATION.small));
  }, [chromeHidden, chrome]);
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chrome.get() }));
  const chromeEvents = chromeHidden ? 'none' : 'box-none';
  const activeOutput = call.outputs.find((output) => output.active);
  const OutputIcon = activeOutput ? OUTPUT_ICONS[activeOutput.type] : call.speaker ? Volume2 : Smartphone;

  return (
    <View style={[styles.root, onVideo && styles.dark]}>
      {outputsOpen && <OutputSheet outputs={call.outputs} onClose={() => setOutputsOpen(false)} />}
      <StatusBar style={onVideo ? 'light' : 'auto'} />
      {onVideo ? (
        <VideoStage call={call} showRemote={showRemote} showLocal={showLocal} top={top} bottom={bottom} onTap={toggleChrome} chromeHidden={chromeHidden} />
      ) : (
        <>
          {background === 'light' ? <CallLight call={call} voice={voice} /> : <CoverBackdrop kind={background} />}
          <Pressable style={StyleSheet.absoluteFill} onPress={toggleChrome} accessibilityLabel={t('appel.commandes')} />
        </>
      )}

      <Reanimated.View pointerEvents={chromeEvents} style={[styles.topBar, { paddingTop: top + spacing.sm }, chromeStyle]}>
        {call.phase !== 'incoming' && !ended ? (
          <Pressable onPress={onMinimize} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('appel.reduire')} style={[styles.minimize, onVideo && styles.minimizeOnVideo]}>
            <ChevronDown size={24} color={textColor} strokeWidth={1.75} />
          </Pressable>
        ) : (
          <View />
        )}
        {/* Retourner la caméra et partager l'écran : en haut à droite, pour garder les quatre boutons de la planche. */}
        {call.phase === 'active' && !ended && (
          <Reanimated.View entering={FadeIn.duration(DURATION.small).easing(EASE)} style={styles.topRight}>
            {call.cameraOn && !call.sharing && (
              <Pressable onPress={chat.switchCamera} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('appel.retourner')} style={[styles.minimize, styles.minimizeOnVideo]}>
                <SwitchCamera size={22} color={textColor} strokeWidth={1.75} />
              </Pressable>
            )}
            <Pressable
              onPress={() => (call.sharing ? chat.toggleShare() : askShare())}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t(call.sharing ? 'appel.arreterPartage' : 'appel.partager')}
              style={[styles.minimize, onVideo && styles.minimizeOnVideo, call.sharing && styles.shareOn]}
            >
              {call.sharing ? <ScreenShareOff size={22} color={fixed.white} strokeWidth={1.75} /> : <ScreenShare size={22} color={textColor} strokeWidth={1.75} />}
            </Pressable>
          </Reanimated.View>
        )}
      </Reanimated.View>

      <Reanimated.View pointerEvents="none" style={[styles.head, onVideo ? styles.headOnVideo : { top: tall * CENTER * width - AVATAR * k * 0.5 }, chromeStyle]}>
        {!onVideo && <SpeakingFace uri={photo} name={name} size={AVATAR * k} voice={voice} ended={ended} />}
        <Text style={[styles.name, !onVideo && { marginTop: 94 * k }, { color: textColor }]} numberOfLines={1}>
          {name}
        </Text>
        {status ? (
          <SwapText text={status} style={[styles.status, { color: call.end === 'network' || call.end === 'missed' ? colors.danger : mutedColor }]} />
        ) : (
          call.startedAt && <Chrono call={call} style={[styles.status, { color: mutedColor }]} />
        )}
        {call.phase === 'active' && !call.remoteCamera && call.video && <Text style={[styles.hint, { color: mutedColor }]}>{t('appel.cameraCoupee')}</Text>}
        {call.remoteSharing && <Text style={[styles.hint, { color: mutedColor }]}>{t('appel.ecranDe', { nom: name })}</Text>}
        {call.sharing && <Text style={[styles.hint, { color: colors.danger }]}>{t('appel.partageEnCours')}</Text>}
      </Reanimated.View>
      <View pointerEvents="none" style={styles.fill} />

      {/* Pas de proposition d'allumer sa caméra quand l'autre partage son écran (ce n'est pas sa caméra). */}
      {call.phase === 'active' && call.remoteCamera && !call.remoteSharing && !call.cameraOn && !chromeHidden && (
        <Reanimated.View entering={enterUp(10, DURATION.screen)} exiting={FadeOut.duration(DURATION.small).easing(EASE)} style={styles.offerWrap}>
          <Text style={[styles.offerText, { color: textColor }]} numberOfLines={1}>
            {t('appel.cameraAllumee', { nom: name })}
          </Text>
          <GrainButton mini label={t('appel.allumerMienne')} icon={<Video size={16} color={fixed.white} strokeWidth={2} />} onPress={() => chat.toggleCamera()} />
        </Reanimated.View>
      )}

      <Reanimated.View pointerEvents={chromeEvents} style={[styles.controls, { paddingBottom: bottom + 32 }, chromeStyle]}>
        {call.phase === 'incoming' ? (
          <View>
          <AnswerPull video={call.video} onAnswer={() => chat.acceptCall()} />
          <View style={styles.answerRow}>
            <RoundButton icon={PhoneOff} label={t('appel.refuser')} variant="danger" onPress={() => chat.declineCall()} onVideo={onVideo} big delay={0} />
            <RoundButton icon={call.video ? Video : Phone} label={t('appel.repondre')} variant="accept" onPress={() => chat.acceptCall()} onVideo={onVideo} big delay={60} />
          </View>
          </View>
        ) : (
          <View style={[styles.activeControls, ended && styles.disabled]} pointerEvents={ended ? 'none' : 'auto'}>
            <RoundButton icon={call.muted ? MicOff : Mic} label={t(call.muted ? 'appel.microCoupe' : 'appel.micro')} active={call.muted} onPress={chat.toggleMute} onVideo={onVideo} delay={0} />
            <RoundButton
              icon={call.cameraOn ? Video : VideoOff}
              label={t(call.cameraOn ? 'appel.camera' : 'appel.cameraCoupee')}
              active={call.cameraOn}
              disabled={call.phase !== 'active'}
              onPress={() => chat.toggleCamera()}
              onVideo={onVideo}
              delay={40}
            />
            <RoundButton
              icon={OutputIcon}
              label={activeOutput ? outputLabel(activeOutput) : t(call.speaker ? 'appel.hautParleur' : 'appel.ecouteurTel')}
              active={call.speaker}
              onPress={call.outputs.length > 2 ? () => setOutputsOpen(true) : chat.toggleSpeaker}
              onVideo={onVideo}
              delay={80}
            />
            <RoundButton
              icon={PhoneOff}
              label={t('appel.raccrocher')}
              variant="danger"
              onPress={() => {
                haptics.action();
                chat.hangUp();
              }}
              onVideo={onVideo}
              delay={120}
            />
          </View>
        )}
      </Reanimated.View>
    </View>
  );
}

function CallPip({ call, name }: { call: CallState; name: string }) {
  const styles = useStyles();
  const colors = useColors();
  const photo = getContactProfile(call.contact).photo_uri;
  const remote = call.phase === 'active' && call.remoteCamera && !!call.remoteUrl && !call.reconnecting;
  const local = call.cameraOn && !!call.localUrl;
  const status = statusText(call);
  return (
    <View style={[StyleSheet.absoluteFill, styles.pip0, (remote || local) && styles.dark]}>
      {remote && local ? (
        <View style={styles.pipStack}>
          <View style={styles.pipHalf}>
            <RoundedVideo url={call.remoteUrl!} mirror={false} radius={6} />
          </View>
          <View style={styles.pipHalf}>
            <RoundedVideo url={call.localUrl!} mirror={call.front} radius={6} />
          </View>
        </View>
      ) : remote ? (
        <RTCView streamURL={call.remoteUrl!} objectFit={call.remoteSharing ? 'contain' : 'cover'} zOrder={0} style={StyleSheet.absoluteFill} />
      ) : local ? (
        <RTCView streamURL={call.localUrl!} objectFit="cover" mirror={call.front} zOrder={0} style={StyleSheet.absoluteFill} />
      ) : null}
      {!remote && !local && (
        <View style={styles.pipAudio}>
          <Avatar uri={photo} size={56} />
          <Text style={[styles.pipName, { color: colors.text }]} numberOfLines={1}>
            {name}
          </Text>
          {status ? (
            <Text style={[styles.pipStatus, { color: colors.textMuted }]} numberOfLines={1}>
              {status}
            </Text>
          ) : (
            // Dans la fenêtre flottante, la durée est tenue par le système : un minuteur JavaScript s'y arrête.
            call.startedMono !== null && <PearChronometer elapsedMs={Math.max(0, performance.now() - call.startedMono)} color={colors.textMuted} style={styles.pipChrono} />
          )}
        </View>
      )}
    </View>
  );
}

// Une vidéo aux coins arrondis : dessinée dans une vue ordinaire (PearVideo, TextureView), que les
// coins rognent vraiment, contrairement à la SurfaceView de RTCView.
function RoundedVideo({ url, mirror, radius }: { url: string; mirror: boolean; radius: number }) {
  return <PearVideoView streamURL={url} mirror={mirror} radius={radius} style={StyleSheet.absoluteFill} />;
}

// L'appel vidéo : une image en grand, l'autre en vignette arrondie qu'on déplace et qui se range dans
// le coin le plus proche. Un appui sur la vignette échange les deux (passage par un bref fondu).
const THUMB_W = 108;
const THUMB_H = 160;
const CONTROLS_H = 250;

function VideoStage({ call, showRemote, showLocal, top, bottom, onTap, chromeHidden }: { call: CallState; showRemote: boolean; showLocal: boolean; top: number; bottom: number; onTap: () => void; chromeHidden: boolean }) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const [localMain, setLocalMain] = useState(false);
  const both = showRemote && showLocal;
  useEffect(() => {
    if (!both) setLocalMain(false);
  }, [both]);
  const veil = useSharedValue(0);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));
  const swap = () => {
    veil.set(1);
    setLocalMain((value) => !value);
    veil.set(timing(0, 240));
  };
  const slots = useMemo(() => {
    const left = 16;
    const right = width - THUMB_W - 16;
    // Commandes masquées : les coins sont les vrais bords du téléphone. Affichées : la vignette reste sous
    // la barre du haut et au-dessus des boutons ; une vignette restée dans un coin du bas remonte en douceur.
    const high = chromeHidden ? top + 12 : top + 64;
    const low = Math.max(high, chromeHidden ? height - bottom - 12 - THUMB_H : height - bottom - CONTROLS_H - THUMB_H);
    return [
      { x: right, y: high },
      { x: left, y: high },
      { x: right, y: low },
      { x: left, y: low },
    ];
  }, [width, height, top, bottom, chromeHidden]);
  const mainLocal = showLocal && (!showRemote || localMain);
  // L'écran partagé du contact en grand : on peut zoomer dedans (pincer, double appui) et s'y déplacer.
  const sharedMain = !mainLocal && call.remoteSharing;
  const main = (
    <RTCView
      streamURL={mainLocal ? call.localUrl! : call.remoteUrl!}
      // Un écran partagé s'affiche en entier (pas rogné) ; une caméra remplit l'écran.
      objectFit={sharedMain ? 'contain' : 'cover'}
      mirror={mainLocal && call.front}
      zOrder={0}
      style={StyleSheet.absoluteFill}
    />
  );
  return (
    <>
      {sharedMain ? <ZoomableShare onTap={onTap}>{main}</ZoomableShare> : main}
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dark, veilStyle]} />
      {!sharedMain && <Pressable style={StyleSheet.absoluteFill} onPress={onTap} accessibilityLabel={t('appel.commandes')} />}
      {both && (
        <SnapDraggable slots={slots} onTap={swap} style={styles.thumbWrap}>
          <Reanimated.View entering={FadeIn.duration(DURATION.small).easing(EASE)} style={styles.thumb}>
            <RoundedVideo url={localMain ? call.remoteUrl! : call.localUrl!} mirror={!localMain && call.front} radius={18} />
          </Reanimated.View>
        </SnapDraggable>
      )}
    </>
  );
}

// --- La lumière de l'appel (planche « Une seule lumière ») ---

// La photo est au centre de l'anneau : à cette part de la hauteur de l'écran.
const CENTER = 0.387;
const AVATAR = 124;
const VOICE_MS = 180;

// Le niveau de sa voix, relu plusieurs fois par seconde. Une voix normale est vers 0,1 : on l'étale.
function useVoice(on: boolean) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!on) {
      setLevel(0);
      return;
    }
    let alive = true;
    const timer = setInterval(() => {
      chat
        .getVoiceLevel()
        .then((value) => alive && setLevel(Math.min(1, Math.max(0, Math.sqrt(value) - 0.07) * 1.7)))
        .catch(() => {});
    }, VOICE_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [on]);
  return level;
}

// Un anneau autour de sa photo : il respire pendant la sonnerie, suit sa voix pendant l'appel, puis se referme
// en s'éteignant quand c'est fini. Un reflet en fait le tour.
function CallLight({ call, voice }: { call: CallState; voice: number }) {
  const { tall } = useUnits();
  const talking = call.phase === 'active' && !call.reconnecting;
  const ended = call.phase === 'ended';
  const light = useMemo<Light>(() => {
    const center = tall * CENTER;
    if (ended) return { arc: ring(center, 0.12, 3, 0), speed: 0.09 };
    if (talking) {
      return {
        arc: ring(center, 0.33, 3, 0.66),
        idle: [...withVoice(Y, -0.034), ...withVoice(CURVE, -0.283), ...withVoice(FORCE, 0.5)],
        glint: running(0.3, 0.55, 0, 0.34),
        speed: 0.3,
      };
    }
    return { arc: ring(center, 0.34, 3, 0.6), idle: [...pulse(FORCE, 0.4, 3), ...pulse(OUTER, 0.3, 3)], glint: running(0.3, 0.55, 0, 0.34) };
  }, [ended, talking, tall]);
  return <LightView light={light} level={voice} />;
}

function SpeakingFace({ uri, name, size, voice, ended }: { uri: string | null | undefined; name: string; size: number; voice: number; ended: boolean }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.set(withTiming(ended ? 0.94 : 1 + 0.025 * voice, { duration: ended ? 600 : VOICE_MS, easing: EASE }));
  }, [voice, ended, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Reanimated.View style={style}>
      <Face uri={uri} name={name} size={size} />
    </Reanimated.View>
  );
}

type IconComponent = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

// Bouton rond de l'appel. Allumé (micro coupé, haut-parleur, caméra) : il se remplit, en fondu.
function RoundButton({
  icon: Icon,
  label,
  onPress,
  active = false,
  variant = 'neutral',
  big = false,
  disabled = false,
  onVideo,
  delay,
}: {
  icon: IconComponent;
  label: string;
  onPress: () => void;
  active?: boolean;
  variant?: 'neutral' | 'danger' | 'accept';
  big?: boolean;
  disabled?: boolean;
  onVideo: boolean;
  // Arrivée en cascade (ms) ; sans valeur, pas d'animation d'entrée.
  delay?: number;
}) {
  const styles = useStyles();
  const colors = useColors();
  const feedback = usePressFeedback();
  const light = usePressLight();
  const follow = useFollow();
  const on = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    on.set(timing(active ? 1 : 0, DURATION.small));
  }, [active, on]);
  const idle = onVideo ? 'rgba(255,255,255,0.18)' : fixed.callButton;
  const lit = onVideo ? fixed.white : colors.text;
  const fill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.get(), [0, 1], [idle, lit]) }));
  const size = big ? 72 : 64;
  const tone = variant === 'danger' ? 'rouge' : variant === 'accept' ? 'vert' : null;
  const solid = tone ? toneSolid(tone) : null;
  const iconColor = solid ? fixed.white : active ? (onVideo ? fixed.black : colors.background) : onVideo ? colors.onMedia : colors.text;
  // L'arrivée en cascade est une valeur animée qui finit toujours à 1, pas une animation d'entrée de
  // Reanimated : interrompue (appel réduit, appel suivant), celle-ci laissait parfois un bouton
  // invisible, souvent le micro, le premier de la rangée.
  const shown = useSharedValue(delay === undefined ? 1 : 0);
  useEffect(() => {
    if (delay === undefined) return;
    shown.set(withDelay(delay, timing(1, DURATION.screen)));
    return () => cancelAnimation(shown);
  }, [delay, shown]);
  const arrive = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateX: follow.x.get() }, { translateY: follow.y.get() + 14 * (1 - shown.get()) }] }));
  return (
    <Reanimated.View style={arrive}>
    <Pressable
      {...follow.handlers}
      onPress={onPress}
      onPressIn={() => {
        feedback.onPressIn();
        light.onPressIn();
      }}
      onPressOut={() => {
        feedback.onPressOut();
        light.onPressOut();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.buttonWrap, disabled && styles.disabled]}
    >
      <Reanimated.View style={[{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }, styles.button, solid ? { backgroundColor: solid } : fill, feedback.style]}>
        {tone && <ToneFill tone={tone} />}
        {/* Sous le doigt, une lueur douce s'allume au centre du rond (planche « Interactions »). */}
        <PressGlow light={light} size={size * 1.4} color={solid ? fixed.white : fixed.pressGlow} strength={0.45} centered={{ width: size, height: size }} />
        <Icon size={big ? 30 : 24} color={iconColor} strokeWidth={1.75} />
      </Reanimated.View>
      {big && (
        <Text style={[styles.buttonLabel, { color: onVideo ? colors.onMedia : colors.textMuted }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {label}
        </Text>
      )}
    </Pressable>
    </Reanimated.View>
  );
}

// Appel réduit : une pastille en haut de l'écran, nom et durée ; un appui ramène l'appel.
// La pastille se déplace au doigt et se range en haut ou en bas de l'écran, à gauche, au milieu ou à
// droite ; un appui ramène l'appel.
const PILL_HEIGHT = 36;

function CallPill({ call, name, onPress }: { call: CallState; name: string; onPress: () => void }) {
  const styles = useStyles();
  const { top, bottom } = useInsets();
  const { width, height } = useWindowDimensions();
  const status = statusText(call);
  const [pillWidth, setPillWidth] = useState(0);
  const slots = useMemo(() => {
    const w = pillWidth || 200;
    const xs = [12, (width - w) / 2, width - w - 12];
    // En bas : au-dessus de la barre des onglets.
    const ys = [top + 4, height - bottom - PILL_HEIGHT - 84];
    return ys.flatMap((y) => xs.map((x) => ({ x, y })));
  }, [pillWidth, width, height, top, bottom]);
  return (
    <Reanimated.View entering={FadeIn.duration(DURATION.small).easing(EASE)} exiting={FadeOut.duration(DURATION.small).easing(EASE)} style={[StyleSheet.absoluteFill, styles.pillLayer]} pointerEvents="box-none">
      <SnapDraggable slots={slots} initial={1} onTap={onPress}>
      <View onLayout={(event) => setPillWidth(event.nativeEvent.layout.width)} accessibilityRole="button" accessibilityLabel={t('appel.revenir')} style={[styles.pill, { maxWidth: width - 24 }]}>
        <ToneFill tone={call.reconnecting ? 'gris' : 'vert'} />
        <View style={styles.pillDot} />
        <Text style={[styles.pillText, styles.pillName]} numberOfLines={1}>
          {name}
        </Text>
        {status ? <Text style={styles.pillText}>· {status}</Text> : call.startedAt ? <Chrono call={call} style={styles.pillText} /> : null}
      </View>
      </SnapDraggable>
    </Reanimated.View>
  );
}

const useStyles = createStyles((colors) => ({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  dark: {
    backgroundColor: fixed.black,
  },
  topBar: {
    paddingHorizontal: spacing.md,
    justifyContent: 'space-between',
    flexDirection: 'row',
  },
  minimize: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: fixed.light.small,
  },
  shareOn: {
    backgroundColor: colors.danger,
  },
  minimizeOnVideo: {
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  head: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  fill: {
    flex: 1,
  },
  topRight: {
    flexDirection: 'row',
    gap: 8,
  },
  headOnVideo: {
    top: 96,
  },
  name: {
    fontSize: 30,
    lineHeight: 33,
    fontWeight: '600',
    letterSpacing: -0.75,
    textAlign: 'center',
  },
  status: {
    marginTop: 6,
    fontSize: 17,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    marginTop: 6,
    fontSize: 14,
  },
  offerWrap: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  offerText: {
    fontSize: 14,
    fontWeight: '500',
  },
  controls: {
    paddingHorizontal: spacing.lg,
  },
  answerRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  activeControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  disabled: {
    opacity: 0.4,
  },
  buttonWrap: {
    alignItems: 'center',
    gap: 6,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    fontSize: 12,
  },
  thumbWrap: {
    zIndex: 2,
    shadowColor: fixed.black,
    shadowRadius: 12,
    elevation: 0,
  },
  thumb: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: 18,
    overflow: 'hidden',
  },
  pipStack: {
    flex: 1,
    gap: 2,
  },
  pipHalf: {
    flex: 1,
  },
  pip0: {
    backgroundColor: colors.background,
  },
  pipAudio: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 8,
  },
  pipName: {
    fontSize: 14,
    fontWeight: '600',
  },
  pipChrono: {
    width: 80,
    height: 20,
  },
  pipStatus: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  // Au-dessus de tout, toucher compris (sur Android, l'élévation décide aussi de qui reçoit le doigt).
  pillLayer: {
    zIndex: 1000,
    elevation: 50,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    overflow: 'hidden',
    backgroundColor: toneSolid('vert'),
    shadowColor: colors.shadow,
    elevation: 6,
  },
  pillName: {
    flexShrink: 1,
  },
  pillDot: {
    flexShrink: 0,
    width: 8,
    height: 8,
    backgroundColor: fixed.white,
    borderRadius: radius.full,
  },
  pillText: {
    color: fixed.white,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
}));
