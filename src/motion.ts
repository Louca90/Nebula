import {
  Easing,
  LinearTransition,
  ReduceMotion,
  withDelay,
  withSpring,
  withTiming,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated';

// Les animations sur le fil natif (Reanimated) : mêmes valeurs que `motion` dans theme.ts.
// Une seule courbe, jamais de rebond. Si Android a « supprimer les animations », chaque animation
// saute directement à sa fin (ReduceMotion.System).

export const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

export const DURATION = {
  press: 110,
  small: 180,
  screen: 180,
  mascot: 420,
} as const;

// Appelée depuis le fil natif (animations d'entrée et de sortie) : c'est un worklet.
function config(duration: number) {
  'worklet';
  return { duration, easing: EASE, reduceMotion: ReduceMotion.System };
}

// Le changement de forme d'un bouton (planche « Boutons vivants ») : taille et coins ensemble, sans dépasser.
export const MORPH_MS = 360;
export function morph(toValue: number) {
  'worklet';
  return withTiming(toValue, { duration: MORPH_MS, easing: Easing.bezier(0.25, 0.9, 0.3, 1), reduceMotion: ReduceMotion.System });
}

// Une valeur qui va vers `toValue` avec la courbe de Pear.
export function timing(toValue: number, duration: number = DURATION.small) {
  'worklet';
  return withTiming(toValue, config(duration));
}

// Apparition : fondu et léger glissement (8 points par défaut, vers le haut si distance > 0).
export function enterUp(distance = 8, duration: number = DURATION.small, delay = 0): EntryExitAnimationFunction {
  return () => {
    'worklet';
    const run = (value: number) => (delay > 0 ? withDelay(delay, withTiming(value, config(duration))) : withTiming(value, config(duration)));
    return {
      initialValues: { opacity: 0, transform: [{ translateY: distance }] },
      animations: { opacity: run(1), transform: [{ translateY: run(0) }] },
    };
  };
}

// Disparition : fondu et léger tassement, sans jamais descendre à une échelle nulle.
export function exitFade(duration: number = DURATION.small): EntryExitAnimationFunction {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 1, transform: [{ scale: 1 }] },
      animations: { opacity: withTiming(0, config(duration)), transform: [{ scale: withTiming(0.96, config(duration)) }] },
    };
  };
}

// Apparition d'une pastille (badge non lu) : fondu et échelle 0,8 → 1.
export function popIn(duration: number = DURATION.small): EntryExitAnimationFunction {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0.8 }] },
      animations: { opacity: withTiming(1, config(duration)), transform: [{ scale: withTiming(1, config(duration)) }] },
    };
  };
}

export function popOut(duration: number = DURATION.small): EntryExitAnimationFunction {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 1, transform: [{ scale: 1 }] },
      animations: { opacity: withTiming(0, config(duration)), transform: [{ scale: withTiming(0.8, config(duration)) }] },
    };
  };
}

// Une liste qui se réordonne : les éléments glissent à leur nouvelle place.
export const reflow = LinearTransition.duration(220).easing(EASE).reduceMotion(ReduceMotion.System);

// Les ressorts des gestes (raideur / amortissement, masse 1), où l'élan du doigt doit continuer : un ressort
// reprend la vitesse là où le doigt l'a laissée. Tous amortis juste assez pour ne jamais dépasser ni
// rebondir. - vif : appuis, détentes ; doux : pages, cartes ; souple : lâcher avec élan.
export const SPRING = {
  vif: { stiffness: 600, damping: 49 },
  doux: { stiffness: 380, damping: 39 },
  souple: { stiffness: 260, damping: 33 },
} as const;

export function spring(toValue: number, kind: keyof typeof SPRING = 'doux', velocity = 0) {
  'worklet';
  return withSpring(toValue, { ...SPRING[kind], mass: 1, velocity, reduceMotion: ReduceMotion.System });
}
