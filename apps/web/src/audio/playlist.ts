import type { MusicTrack } from '@freepotato/protocol';

/**
 * Picks the next track. `random`: any track but the one just played (the lobby).
 * `shuffle`: every track once in a random order, then a new order that does not
 * start with the last track (the game).
 */
export class Playlist {
  readonly #order: 'random' | 'shuffle';
  readonly #random: () => number;
  #tracks: MusicTrack[] = [];
  #queue: MusicTrack[] = [];
  #last: MusicTrack | null = null;

  constructor(order: 'random' | 'shuffle', random: () => number = Math.random) {
    this.#order = order;
    this.#random = random;
  }

  get tracks(): MusicTrack[] {
    return this.#tracks;
  }

  /** Replaces the tracks; queued tracks that are gone are dropped. */
  setTracks(tracks: MusicTrack[]): void {
    this.#tracks = tracks;
    const ids = new Set(tracks.map((track) => track.id));
    this.#queue = this.#queue.filter((track) => ids.has(track.id));
  }

  has(track: MusicTrack | null): boolean {
    return track !== null && this.#tracks.some((candidate) => candidate.id === track.id);
  }

  next(): MusicTrack | null {
    if (this.#tracks.length === 0) return null;
    const avoid = this.#last?.id;
    let track: MusicTrack;
    if (this.#order === 'random') {
      const choices = this.#tracks.filter((candidate) => candidate.id !== avoid);
      const pool = choices.length > 0 ? choices : this.#tracks;
      track = pool[Math.floor(this.#random() * pool.length)]!;
    } else {
      if (this.#queue.length === 0) this.#queue = this.#shuffled(avoid);
      track = this.#queue.shift()!;
    }
    this.#last = track;
    return track;
  }

  #shuffled(avoidFirst: string | undefined): MusicTrack[] {
    const order = [...this.#tracks];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.#random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    if (order.length > 1 && order[0]!.id === avoidFirst) order.push(order.shift()!);
    return order;
  }
}
