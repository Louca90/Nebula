// Nébula, « Pouce contre pouce » : garder les deux téléphones d'accord.
//
// Le pouce part par deux chemins à la fois (connexion directe et Firebase, chiffré dans les deux cas) :
// chaque annonce porte son heure d'envoi, pour écarter un doublon ou une annonce dépassée par une autre.
//
// Les deux téléphones battent au même rythme malgré des horloges différentes : chacun mesure l'écart
// « heure de réception - heure d'envoi » le plus petit, et l'envoie à l'autre. La demi-différence des deux
// écarts donne le décalage des horloges, le temps de trajet s'annulant.

export type ThumbNews = { down: boolean; at: number | null; gap: number | null };

const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// Ce qui arrive n'est jamais supposé valide. Une ancienne version n'envoie que l'état.
export function parseThumb(data: { state?: unknown; at?: unknown; gap?: unknown }): ThumbNews {
  return { down: data.state === 'down', at: finite(data.at), gap: finite(data.gap) };
}

// Une annonce bien plus ancienne que la dernière : l'horloge de l'autre a été reculée, on repart d'elle.
const CLOCK_JUMP_MS = 60 * 1000;

export class ThumbSync {
  private lastAt: number | null = null;
  private mine: number | null = null;
  private theirs: number | null = null;

  // Rend false si l'annonce est un doublon ou si une plus récente est déjà arrivée.
  receive(news: ThumbNews, now: number): boolean {
    if (news.at === null) return true;
    const jumped = this.lastAt !== null && this.lastAt - news.at > CLOCK_JUMP_MS;
    if (jumped) this.mine = null;
    this.mine = this.mine === null ? now - news.at : Math.min(this.mine, now - news.at);
    if (this.lastAt !== null && !jumped && news.at <= this.lastAt) return false;
    this.lastAt = news.at;
    if (news.gap !== null) this.theirs = news.gap;
    return true;
  }

  // L'écart mesuré ici, à joindre aux annonces.
  gap() {
    return this.mine;
  }

  // L'heure commune aux deux téléphones, à mi-chemin des deux horloges.
  sharedNow(now: number) {
    return this.mine === null || this.theirs === null ? now : now - (this.mine - this.theirs) / 4;
  }

  // Dans combien de temps tombe le prochain battement commun.
  untilBeat(now: number, period: number) {
    const shared = this.sharedNow(now);
    return period - (((shared % period) + period) % period);
  }
}
