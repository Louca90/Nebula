import { Children, ComponentRef, createContext, Fragment, isValidElement, ReactNode, useContext, useRef } from 'react';
import { Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { Glyph } from '../light/Glyph';
import { Idle } from '../light/parts';
import { createStyles, fixed, spacing, useColors } from '../theme';
import { popFrom, type PopItem } from './popMenu';
import { WakePressable } from './pressLight';

// Un groupe de réglages (planche « Une seule lumière », écran Profil) : un titre discret, puis des lignes
// posées à même la page, séparées par un filet, sans carte ni rond autour des icônes. Au repos, les icônes
// penchent un peu, une par une, jamais ensemble. Sert au Profil et à toutes les pages de réglages.
export function SettingsGroup({ title, children, before }: { title?: string; children?: ReactNode; before?: ReactNode }) {
  const styles = useStyles();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.group}>
      {!!title && (
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      )}
      {before}
      {rows.length > 0 && (
        <View style={styles.card}>
          {rows.map((row, index) => (
            <Fragment key={row.key ?? index}>
              {index > 0 && <View style={styles.separator} />}
              <RowTurn.Provider value={index}>{row}</RowTurn.Provider>
            </Fragment>
          ))}
        </View>
      )}
    </View>
  );
}

// La place de la ligne dans son groupe : le tour de son icône.
const RowTurn = createContext(0);

type RowProps = {
  icon: LucideIcon;
  label: string;
  // Sous le libellé (explication, version…).
  detail?: string | null;
  // À droite, en gris (valeur choisie).
  value?: string | null;
  onPress?: () => void;
  // Par défaut, une ligne qui ouvre quelque chose a une flèche.
  chevron?: boolean;
  // À droite, à la place de la flèche (interrupteur).
  right?: ReactNode;
  // Un petit choix (langue…) : le menu sort de la ligne au lieu d'une feuille (planche « Interactions »).
  menu?: () => PopItem[];
};

export function SettingRow({ icon: Icon, label, detail, value, onPress, chevron = !!onPress, right, menu }: RowProps) {
  const colors = useColors();
  const styles = useStyles();
  const self = useRef<ComponentRef<typeof View>>(null);
  const turn = useContext(RowTurn);
  const content = (
    <>
      <Idle kind="wiggle" delay={1 + (turn % 5) * 1.9}>
        <Icon size={21} color={colors.textMuted} strokeWidth={1.7} />
      </Idle>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        {!!detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
      {!!value && <Text style={styles.value}>{value}</Text>}
      {right}
      {chevron && <Glyph name="go" size={18} color={colors.textMuted} />}
    </>
  );
  if (!onPress && !menu) return <View style={styles.row}>{content}</View>;
  // Sous le doigt, le fond de la ligne s'éveille en lilas.
  return (
    <WakePressable ref={self} onPress={menu ? () => popFrom(self, menu(), 240) : onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {content}
    </WakePressable>
  );
}

const useStyles = createStyles((colors) => ({
  group: {
    gap: spacing.sm,
  },
  title: {
    marginHorizontal: 4,
    fontSize: 14,
    fontWeight: '500',
    color: colors.textMuted,
  },
  card: {
    overflow: 'hidden',
  },
  separator: {
    height: 1,
    backgroundColor: fixed.light.line,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 55,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
  },
  label: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  detail: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  value: {
    fontSize: 14,
    color: colors.textMuted,
  },
}));
