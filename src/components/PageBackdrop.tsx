import { StyleSheet } from 'react-native';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';

import { type PageId, usePageBackdrop } from '../couple/backdrop';
import type { Light } from '../light/arcs';
import { useLight, usePageClock } from '../light/page';
import { useColors } from '../theme';
import { Backdrop, type BackdropKind } from './nebula';

const FADE_MS = 260;

// Un fond qui cache la lumière : il arrive en fondu avec la page.
export function CoverBackdrop({ kind }: { kind: BackdropKind | null }) {
  const colors = useColors();
  const clock = usePageClock();
  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, clock.get() / FADE_MS) }));
  return (
    <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }, fade]}>
      {kind && <Backdrop kind={kind} />}
    </Reanimated.View>
  );
}

// Le fond d'une page, tel que réglé dans Réglages → Apparence → Fond des pages (ou son fond d'origine).
// light : la lumière de cette page, montrée par la vue unique posée derrière toutes les pages.
export function PageBackdrop({ page, light = null }: { page: PageId; light?: Light | null }) {
  const kind = usePageBackdrop(page);
  useLight(kind === 'light' ? light : null);
  return kind === 'light' && light ? null : <CoverBackdrop kind={kind === 'light' ? null : kind} />;
}
