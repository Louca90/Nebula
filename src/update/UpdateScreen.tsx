import { useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { formatSize } from '../chat/files';
import { LilyFill } from '../components/Lily';
import { Screen, useNavigationBarHeight } from '../components/ui';
import { FORCE, OUTER, passing, pulse, sway, Y, type Light } from '../light/arcs';
import { LightView } from '../light/LightView';
import { LightPage, Rise, startClock, useUnits } from '../light/page';
import { LightButton, SwapText } from '../light/parts';
import { createStyles, fixed } from '../theme';
import { Release } from './release';
import { canSkipUpdate, getInstallPermission, previewUpdateScreen, requestInstallPermission, skipUpdateOnce, startUpdate, useUpdateState } from './updates';
import { t } from '../i18n';
import { useSharedValue } from 'react-native-reanimated';

// Planche « Une seule lumière », Mise à jour : un horizon bleu qui respire sous le texte, et qui se lève avec le
// téléchargement. Deux boutons de la même taille.
// Plein écran et bloquant : ni le bouton retour ni le geste ne le ferment. On met à jour, ou on quitte.
export function UpdateScreen({ release }: { release: Release }) {
  const styles = useStyles();
  const update = useUpdateState();
  const { phase, progress, error, preview } = update;
  const bottom = useNavigationBarHeight();
  const { width, tall, k } = useUnits();
  const clock = useSharedValue(0);
  useEffect(() => startClock(clock), [clock]);
  const loading = phase === 'downloading';
  const checking = phase === 'verifying';
  const ready = phase === 'installing';
  const done = checking || ready;

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, []);

  // Au retour des réglages d'Android, la mise à jour reprend toute seule si l'autorisation est donnée.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && phase === 'permission' && getInstallPermission()) startUpdate();
    });
    return () => subscription.remove();
  }, [phase]);

  // L'horizon est posé juste au-dessus des boutons ; téléchargé, il est monté derrière le texte.
  const [shore, setShore] = useState(tall * 0.72);
  const risen = done ? 1 : loading ? progress : 0;
  const light = useMemo<Light>(
    () => ({
      arc: [0.5, shore + (tall * 0.315 - shore) * risen, -90, 0.5 + 0.6 * risen, 0.3, 0.05 + 0.3 * risen, 0.85, 0.8 + 0.15 * risen],
      color: 'bleu',
      idle: risen > 0 ? [] : [...sway(Y, 0.045, 8), ...pulse(OUTER, 0.35, 8), ...pulse(FORCE, 0.2, 8)],
      glint: risen > 0 ? [] : passing(8, 0.7),
      speed: risen > 0 ? 0.2 : 0.06,
    }),
    [risen, tall, shore],
  );

  const total = formatSize(release.apkSize);
  const detail =
    loading ? t('lumiere.majFait', { fait: formatSize(release.apkSize * progress), total })
    : checking ? t('maj.verification')
    : ready ? t('maj.confirmer')
    : phase === 'permission' ? t('maj.autoriser')
    : phase === 'failed' ? t('maj.echec', { erreur: error ?? '' })
    : t('lumiere.majVersion', { version: release.version, taille: total });

  return (
    <Screen solid>
      <LightView light={light} />
      <LightPage pageKey={null} clock={clock}>
        <View style={[styles.content, { paddingBottom: bottom + 24 }]}>
          {/* Le lys se remplit avec le téléchargement, pâle au départ, plein quand tout est arrivé. */}
          <Rise i={0} style={[styles.lily, { marginTop: 72 * k }]}>
            <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round((loading ? progress : 1) * 100) }}>
              <LilyFill size={76 * k} color={fixed.light.ink} trackColor={fixed.light.dot} progress={loading ? progress : 1} />
            </View>
          </Rise>
          <Rise i={1} style={styles.big}>
            {loading ? (
              <SwapText id="number" text={String(Math.round(progress * 100))} style={[styles.number, { fontSize: 112 * k, lineHeight: 118 * k }]} />
            ) : (
              <SwapText text={done ? t('lumiere.majPrete') : t('maj.disponible')} style={[styles.title, { fontSize: 38 * k, lineHeight: 41 * k }]} />
            )}
          </Rise>
          <Rise i={2}>
            <SwapText id={loading ? 'loading' : detail} text={detail} style={[styles.detail, phase === 'failed' && styles.failed]} />
          </Rise>
          <Rise i={3} style={styles.notes}>
            {!loading && !done && (
              <ScrollView contentContainerStyle={styles.notesIn} showsVerticalScrollIndicator={false}>
                <Text style={styles.notesText}>{release.summary || t('maj.prete')}</Text>
                <Pressable onPress={() => Linking.openURL(release.pageUrl)} hitSlop={8} accessibilityRole="link">
                  <Text style={styles.link}>{t('maj.toutLeDetail')}</Text>
                </Pressable>
                {preview && (
                  <Pressable onPress={() => previewUpdateScreen(false)} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.link}>{t('maj.fermerApercu')}</Text>
                  </Pressable>
                )}
              </ScrollView>
            )}
          </Rise>
          <View onLayout={(event) => setShore((event.nativeEvent.layout.y - 23 * k) / width)}>
            <Rise i={4} style={styles.buttons}>
              {phase === 'permission' ? (
                <LightButton label={t('commun.ouvrirReglages')} color="bleu" icon="go" onPress={requestInstallPermission} />
              ) : phase === 'failed' ? (
                <LightButton label={t('maj.reessayer')} color="bleu" icon="turn" onPress={startUpdate} />
              ) : (
                <LightButton
                  label={ready ? t('maj.installer') : checking ? t('lumiere.majVerif') : loading ? t('lumiere.majEnCours') : t('maj.mettreAJour')}
                  color="bleu"
                  icon={ready ? 'check' : loading || checking ? undefined : 'down'}
                  progress={loading ? progress : 1}
                  onPress={() => {
                    if (!loading && !checking) startUpdate();
                  }}
                />
              )}
              {phase === 'failed' && canSkipUpdate(update) && <LightButton label={t('maj.continuer')} icon="go" onPress={skipUpdateOnce} />}
              <LightButton label={t('maj.quitter')} icon="out" onPress={() => BackHandler.exitApp()} />
            </Rise>
          </View>
        </View>
      </LightPage>
    </Screen>
  );
}

const useStyles = createStyles((colors) => ({
  content: { flex: 1, paddingHorizontal: 20 },
  lily: { alignItems: 'center' },
  big: { marginTop: 24, minHeight: 132, alignItems: 'center', justifyContent: 'center' },
  title: { maxWidth: 280, fontWeight: '600', letterSpacing: -1, textAlign: 'center', color: colors.text },
  number: { fontWeight: '500', letterSpacing: -8, paddingRight: 8, textAlign: 'center', fontVariant: ['tabular-nums'], color: colors.text },
  detail: { fontSize: 16, lineHeight: 22, textAlign: 'center', fontVariant: ['tabular-nums'], color: fixed.light.label },
  failed: { color: colors.danger },
  notes: { flex: 1, marginTop: 18, marginBottom: 18 },
  notesIn: { alignItems: 'center', gap: 12 },
  notesText: { fontSize: 15, lineHeight: 22, textAlign: 'center', color: colors.textMuted },
  link: { fontSize: 15, fontWeight: '500', paddingVertical: 4, color: colors.text },
  buttons: { gap: 10 },
}));
