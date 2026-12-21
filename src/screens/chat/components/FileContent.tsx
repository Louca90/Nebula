import { useRef, useState } from 'react';
import { Image, ImageStyle, Pressable, StyleProp, StyleSheet, Text, View } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { timing } from '../../../motion';
import { FileText, Images, Mic, Play } from 'lucide-react-native';

import { Message } from '../../../chat/database';
import { formatSize } from '../../../chat/files';
import { useMediaPreview } from '../../../chat/media';
import { parseMeta } from '../../../chat/meta';
import { jpegDataUri } from '../../../chat/thumb';
import { chat } from '../../../chat/manager';
import { Pear } from '../../../components/Pear';
import { LikeBurst } from '../../../components/LikeAnimation';
import { LiquidVeil } from '../../../components/liquid';
import { TransferPear } from '../../../components/TransferPear';
import { useDoubleTap } from '../hooks/useDoubleTap';
import { useTransferAnimation } from '../hooks/useTransferAnimation';
import { BubblePalette, createStyles, fixed, radius, spacing, useColors } from '../../../theme';

import { LONG_PRESS_MS, MEDIA_WIDTH } from '../constants';
import { isBareMedia, isMediaDeleted, isSticker } from '../format';
import { useChatStyles } from '../styles';
import { Rect, ViewRef } from '../types';
import { t } from '../../../i18n';
import { useTransferProgress } from '../hooks/useTransferProgress';
import { GrainOverlay } from '../../../components/nebula';

// style : la taille d'une case d'album (lot 4.5), à la place du carré de 220 points.
// Décale le motif liquide d'une bulle à l'autre (deux envois côte à côte ne coulent pas pareil).
function seedOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h * 0.37;
}

export function VideoPreview({ message, style }: { message: Message; style?: StyleProp<ImageStyle> }) {
  const styles = useStyles();
  const colors = useColors();
  // Miniature gardée chiffrée (lot 2.3), déchiffrée pour l'affichage.
  const thumbnail = useMediaPreview(message);

  return (
    <View style={[styles.video, style]}>
      {thumbnail && <Image source={{ uri: thumbnail }} style={[styles.image, style]} resizeMode="cover" />}
      <View style={styles.playButton}>
        <Play size={24} color={colors.onMedia} fill={colors.onMedia} strokeWidth={1.75} />
      </View>
    </View>
  );
}

type FileContentProps = {
  message: Message;
  palette: BubblePalette;
  mediaHidden?: boolean;
  onOpen: (rect: Rect) => void;
  onLongPress: () => void;
  // Appelé dès que le doigt touche le média : la visionneuse prépare l'image pendant la fenêtre du double appui.
  onPrepare?: () => void;
  // Fichier trop lourd proposé par l'autre : on le reçoit ou on le refuse.
  onAccept?: () => void;
  onRefuse?: () => void;
  // Double appui sur une photo ou une vidéo : un like, avec un grand cœur au milieu. L'appui simple
  // n'ouvre alors le média qu'une fois la fenêtre du double appui passée ; l'appui long ne change pas.
  onLike?: () => void;
};

// Photo chiffrée sur le disque (lot 2.3) : affichée depuis sa copie déchiffrée.
export function ImagePreview({ message, style }: { message: Message; style?: StyleProp<ImageStyle> }) {
  const styles = useStyles();
  const source = useMediaPreview(message);
  // Un sticker garde sa forme : entier, sur fond transparent, sans coins arrondis.
  if (isSticker(message)) return source ? <Image source={{ uri: source }} style={styles.sticker} resizeMode="contain" /> : <View style={styles.sticker} />;
  if (source) return <Image source={{ uri: source }} style={[styles.image, style]} resizeMode="cover" />;
  // Le temps du déchiffrement : la miniature floue, si le message en a une.
  const thumb = parseMeta(message.meta).thumb;
  return thumb ? <BlurThumb thumb={thumb} style={style} /> : <View style={[styles.image, style]} />;
}

// Miniature floue (lot 4.4) : la toute petite image reçue avec l'offre, agrandie et floutée, pendant
// que le fichier arrive.
// icon : l'icône du média (lecture pour une vidéo, photo sinon) posée au centre une fois l'image chargée.
export function BlurThumb({ thumb, label, icon, style }: { thumb: string; label?: string; icon?: 'image' | 'video'; style?: StyleProp<ImageStyle> }) {
  const styles = useStyles();
  const colors = useColors();
  // La couverture et son icône apparaissent en fondu, une fois l'image décodée (jamais de cadre vide qui saute).
  const shown = useSharedValue(0);
  const shownStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <View style={[styles.video, !!icon && styles.coverBare, style]}>
      <Reanimated.Image source={{ uri: jpegDataUri(thumb) }} style={[styles.image, style, shownStyle]} resizeMode="cover" blurRadius={6} onLoad={() => shown.set(timing(1, 180))} />
      {icon && (
        <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.coverIcon, shownStyle]}>
          <View style={styles.playButton}>
            {icon === 'video' ? <Play size={24} color={colors.onMedia} fill={colors.onMedia} strokeWidth={1.75} /> : <Images size={22} color={colors.onMedia} strokeWidth={1.75} />}
          </View>
        </Reanimated.View>
      )}
      {label && (
        <View style={[styles.metaPill, styles.thumbLabel]}>
          <Text style={[styles.time, { color: colors.onMedia }]}>{label}</Text>
        </View>
      )}
    </View>
  );
}

export function FileContent({ message, palette, mediaHidden, onOpen, onLongPress, onPrepare, onAccept, onRefuse, onLike }: FileContentProps) {
  const styles = useStyles();
  const colors = useColors();
  const media = useRef<ViewRef>(null);
  const bare = isBareMedia(message);
  const foreground = bare ? colors.text : palette.text;
  const secondary = bare ? colors.textMuted : palette.muted;
  // L'avancement du transfert est lu ici : la bulle, elle, ne se redessine que si son message change.
  const progress = useTransferProgress(message.id);
  const transfer = useTransferAnimation(message, progress);
  const open = () => media.current?.measureInWindow((x, y, width, height) => onOpen({ x, y, width, height }));
  // Photo ou vidéo pas encore arrivée (ou proposée) : sa miniature floue à la place de la ligne de fichier.
  const waiting = message.status === 'receiving' || message.status === 'offered';
  // Vue unique (lot 4.7) : jamais d'aperçu. L'expéditeur ne peut pas la rouvrir ; le destinataire, une fois.
  const once = message.view_once ?? 0;
  const onceLocked = once > 0 && (message.mine === 1 || once === 2 || !message.file_uri);
  const onceDetail =
    message.status === 'receiving' || message.status === 'offered'
      ? formatSize(message.file_size ?? 0)
      : once === 2
        ? t('unique.ouverte')
        : message.mine === 1
          ? t(message.status === 'sending' ? 'unique.envoi' : 'unique.envoyee')
          : t('unique.voir');
  const thumb = waiting && (message.kind === 'image' || message.kind === 'video') ? parseMeta(message.meta).thumb : undefined;
  // Un média affiché (photo, vidéo, miniature floue) montre son transfert par la poire qui mûrit dans
  // son coin ; une ligne de fichier, par la poire à la place de l'icône et la barre dessous.
  // Proposé, pas encore accepté : une ligne compacte (petite miniature floue, nom, taille) au-dessus
  // des deux boutons, au lieu du grand carré, qui prenait tout l'écran sur un petit téléphone.
  const offered = message.status === 'offered';
  const onMedia = once === 0 && (bare || (!!thumb && !offered));
  const liquid = onMedia && bare && message.mine === 1 && !isSticker(message) && transfer.visible;
  const [heart, setHeart] = useState(0);
  const likeable = !!onLike && once === 0 && (message.kind === 'image' || message.kind === 'video');
  const press = useDoubleTap(
    likeable
      ? () => {
          setHeart(Date.now());
          onLike?.();
        }
      : undefined,
    open,
  );

  return (
    <Pressable
      ref={media}
      onPress={press}
      onPressIn={onPrepare}
      onLongPress={onLongPress}
      delayLongPress={LONG_PRESS_MS}
      disabled={message.status === 'receiving' || message.status === 'offered' || message.status === 'refused' || isMediaDeleted(message) || onceLocked}
      style={mediaHidden && styles.hidden}
    >
      {once > 0 ? (
        <View style={styles.fileRow}>
          <View style={[styles.onceBadge, { borderColor: foreground }, once === 2 && styles.onceSpent]}>
            <Text style={[styles.onceDigit, { color: foreground }]}>1</Text>
          </View>
          <View style={styles.fileText}>
            <Text style={[styles.fileName, { color: foreground }]} numberOfLines={1}>{message.kind === 'video' ? t('unique.video') : t('unique.photo')}</Text>
            <Text style={[styles.time, { color: secondary }]}>
              {onceDetail}
              {message.status === 'refused' ? (message.mine === 1 ? t('chat.refuseParContact') : t('chat.refuse')) : ''}
            </Text>
          </View>
        </View>
      ) : bare && message.kind === 'image' ? (
        <ImagePreview message={message} />
      ) : bare ? (
        <View pointerEvents="none">
          <VideoPreview message={message} />
        </View>
      ) : thumb && !offered ? (
        // En réception : seulement la couverture floutée et l'icône, sans bulle ni étiquette.
        <BlurThumb thumb={thumb} icon={message.kind === 'video' ? 'video' : 'image'} />
      ) : (
        <View style={styles.fileRow}>
          {thumb ? (
            <Image source={{ uri: jpegDataUri(thumb) }} style={styles.offerThumb} resizeMode="cover" blurRadius={3} />
          ) : transfer.visible ? (
            // La poire « Envoi » suit le transfert, puis passe en « Vérifié » quand il est fini.
            <View style={styles.fileIcon}>
              <Pear height={24} color={foreground} state={transfer.confirmed ? 'leaf' : 'ripening'} progress={transfer.progress} leafColor={colors.signatureStrong} />
            </View>
          ) : message.kind === 'video' ? (
            <Play size={24} color={foreground} strokeWidth={1.75} />
          ) : message.kind === 'audio' ? (
            <Mic size={24} color={foreground} strokeWidth={1.75} />
          ) : message.kind === 'image' ? (
            <Images size={24} color={foreground} strokeWidth={1.75} />
          ) : (
            <FileText size={24} color={foreground} strokeWidth={1.75} />
          )}
          <View style={styles.fileText}>
            <Text style={[styles.fileName, { color: foreground }]} numberOfLines={1} ellipsizeMode="middle">
              {thumb ? (message.kind === 'video' ? t('apercu.video') : t('apercu.photo')) : message.text}
            </Text>
            <Text style={[styles.time, { color: secondary }]}>
              {isMediaDeleted(message) ? t('stockage.mediaSupprime') : formatSize(message.file_size ?? 0)}
              {message.status === 'refused' ? (message.mine === 1 ? t('chat.refuseParContact') : t('chat.refuse')) : ''}
            </Text>
          </View>
        </View>
      )}
      {message.status === 'offered' && message.mine === 0 && (
        <View style={styles.offerActions}>
          <Pressable onPress={onAccept} accessibilityRole="button" style={[styles.offerButton, { backgroundColor: palette.text }]}>
            <GrainOverlay opacity={0.45} />
            <Text style={[styles.offerLabel, { color: palette.background }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('chat.recevoir')}</Text>
          </Pressable>
          <Pressable onPress={onRefuse} accessibilityRole="button" style={[styles.offerButton, { backgroundColor: palette.track }]}>
            <GrainOverlay opacity={0.3} />
            <Text style={[styles.offerLabel, { color: palette.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('chat.refuser')}</Text>
          </Pressable>
        </View>
      )}
      {liquid && (
        // Planche « Dégradés vivants » : sur la couverture de ma photo ou vidéo, le liquide naît sur les bords
        // et gagne vers le centre au vrai pourcentage, avec la poire « Envoi » dans le coin ; à la fin il
        // remplit tout, s'efface, et la photo apparaît.
        <View pointerEvents="none" style={styles.liquid}>
          <LiquidVeil progress={transfer.progress} done={transfer.confirmed} radius={radius.md} seed={seedOf(message.id)} />
        </View>
      )}
      {onMedia && <TransferPear transfer={transfer} />}
      {likeable && <LikeBurst token={heart} size={72} style={StyleSheet.absoluteFill} />}
    </Pressable>
  );
}

const useLocalStyles = createStyles((colors) => ({
  liquid: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  video: {
    width: MEDIA_WIDTH,
    height: MEDIA_WIDTH,
    borderRadius: radius.md,
    backgroundColor: colors.onDarkTrack,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Pas de fond tant que l'image n'est pas chargée : rien n'apparaît avant la couverture.
  coverBare: {
    backgroundColor: fixed.transparent,
  },
  coverIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerThumb: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
  },
  image: {
    width: MEDIA_WIDTH,
    height: MEDIA_WIDTH,
    borderRadius: radius.md,
  },
  sticker: {
    width: 140,
    height: 140,
  },
  onceBadge: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    borderWidth: 1.75,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  onceSpent: {
    opacity: 0.45,
  },
  onceDigit: {
    fontSize: 13,
    fontWeight: '700',
  },
  thumbLabel: {
    position: 'absolute',
    left: spacing.sm,
    bottom: spacing.sm,
  },
  offerActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  offerButton: {
    overflow: 'hidden',
    flex: 1,
    height: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: Math.min(180, MEDIA_WIDTH),
  },
  fileIcon: {
    width: 24,
    alignItems: 'center',
  },
  fileText: {
    flexShrink: 1,
  },
  fileName: {
    fontSize: 15,
    fontWeight: '500',
  },
  progressTrack: {
    height: 3,
    borderRadius: radius.full,
    marginTop: spacing.sm,
    overflow: 'hidden',
  },
  progressBar: {
    height: 3,
  },
}));

const useStyles = () => useChatStyles(useLocalStyles());
