import type { BeatState } from '../audio/beat.ts';

/**
 * Moves played on top of the steady dance. Phrase-end flourishes: `handsUp`
 * (hands up, a big grin), `spin` (a turn on the spot), `pump` (both fists up,
 * gabber only). Power moves, rare, on the floor: `headspin`, `backspin`.
 */
export type DanceMoveKind = 'handsUp' | 'spin' | 'pump' | 'headspin' | 'backspin';

export interface DanceMove {
  kind: DanceMoveKind;
  /** The beat it starts on (a bar start). */
  start: number;
  /** How long it lasts, in beats. */
  beats: number;
}

/** `groove` is the usual sway; `gabber` stomps and pumps to fast music. */
export type DanceStyle = 'groove' | 'gabber';

export interface DancePlan {
  style: DanceStyle;
  move: DanceMove | null;
}

export const BEATS_PER_BAR = 4;
/** Music is counted in phrases of 8 bars (32 beats). */
export const PHRASE_BARS = 8;

export const MOVE_BEATS: Record<DanceMoveKind, number> = {
  handsUp: 4,
  spin: 4,
  pump: 4,
  headspin: 16,
  backspin: 16,
};

const POWER_MOVES = ['headspin', 'backspin'] as const satisfies readonly DanceMoveKind[];

export const isPowerMove = (kind: DanceMoveKind) =>
  (POWER_MOVES as readonly DanceMoveKind[]).includes(kind);

/** Gabber starts above this tempo and ends below the lower one, so it does not flicker. */
export const GABBER_BPM = { on: 160, off: 150 } as const;
/** Flourishes and power moves need the music at least this lively (0..1). */
const LOUD = 0.6;
/** A spin ends every 4th phrase (every 32 bars); the other phrases end with hands up. */
const SPIN_EVERY_PHRASES = 4;
/** A power move comes once per track, somewhere in this part of it. */
const POWER_WINDOW = { from: 0.3, to: 0.7 } as const;
/** Without a known track (tempo heard, not given), one power move per 64 bars. */
const FREE_POWER_BEATS = 64 * BEATS_PER_BAR;

/** A stable number in [0, 1) for a string (FNV-1a). */
export function hashUnit(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 2 ** 32;
}

const mod = (value: number, divisor: number) => ((value % divisor) + divisor) % divisor;

/** Where in a known track its power move is due, in beats, and which one it is. */
export function trackPowerMove(trackId: string, trackBeats: number) {
  const at = POWER_WINDOW.from + (POWER_WINDOW.to - POWER_WINDOW.from) * hashUnit(trackId);
  const kind = POWER_MOVES[Math.floor(hashUnit(`${trackId}:move`) * POWER_MOVES.length)]!;
  return { beat: at * trackBeats, kind };
}

/**
 * Decides what the mascot dances, bar by bar: the style from the tempo, a
 * flourish at the end of each phrase while the music is lively, and a power
 * move once per track (on the same spot of the track every time it plays,
 * moved to the next lively phrase when that spot is quiet). Feed it the beat
 * every frame; decisions are made on bar starts and hold for the whole move.
 */
export class Choreographer {
  #plan: DancePlan = { style: 'groove', move: null };
  #bar = Number.NaN;
  #trackId: string | null = null;
  #powerDone = false;
  #nextFreePower: number | null = null;
  #powerCount = 0;

  update(beat: BeatState): DancePlan {
    const trackId = beat.track?.id ?? null;
    if (trackId !== this.#trackId) {
      // A new track counts its beats from zero again.
      this.#trackId = trackId;
      this.#powerDone = false;
      this.#bar = Number.NaN;
      this.#set({ move: null });
    }

    const bar = Math.floor(beat.beat / BEATS_PER_BAR);
    if (bar !== this.#bar) {
      this.#bar = bar;
      this.#onBar(bar, beat);
    }

    const move = this.#plan.move;
    if (move && (beat.beat >= move.start + move.beats || beat.beat < move.start - 1)) {
      this.#set({ move: null });
    }
    return this.#plan;
  }

  get plan(): DancePlan {
    return this.#plan;
  }

  #set(changes: Partial<DancePlan>) {
    this.#plan = { ...this.#plan, ...changes };
  }

  #onBar(bar: number, beat: BeatState) {
    const style = this.#styleFor(beat.bpm);
    if (style !== this.#plan.style) this.#set({ style, move: null });

    const running = this.#plan.move;
    if (running && beat.beat < running.start + running.beats) return;

    const start = bar * BEATS_PER_BAR;
    const phraseBar = mod(bar, PHRASE_BARS);
    const phrase = Math.floor(bar / PHRASE_BARS);
    const loud = beat.active && beat.intensity >= LOUD;
    let kind: DanceMoveKind | null = null;

    if (style === 'gabber') {
      if (phraseBar === PHRASE_BARS - 1 && loud) kind = 'pump';
    } else if (phraseBar === 0 && loud) {
      kind = this.#duePowerMove(beat);
    } else if (phraseBar === PHRASE_BARS - 1) {
      if (mod(phrase, SPIN_EVERY_PHRASES) === SPIN_EVERY_PHRASES - 1) kind = 'spin';
      else if (loud) kind = 'handsUp';
    }
    this.#set({ move: kind ? { kind, start, beats: MOVE_BEATS[kind] } : null });
  }

  #styleFor(bpm: number | null): DanceStyle {
    if (bpm === null) return this.#plan.style;
    if (this.#plan.style === 'groove') return bpm > GABBER_BPM.on ? 'gabber' : 'groove';
    return bpm < GABBER_BPM.off ? 'groove' : 'gabber';
  }

  #duePowerMove(beat: BeatState): DanceMoveKind | null {
    const track = beat.track;
    if (track?.beats) {
      if (this.#powerDone) return null;
      const due = trackPowerMove(track.id, track.beats);
      // Not so late that the track ends in the middle of it.
      const fits = beat.beat + MOVE_BEATS[due.kind] + BEATS_PER_BAR <= track.beats;
      if (beat.beat < due.beat || !fits) return null;
      this.#powerDone = true;
      return due.kind;
    }
    this.#nextFreePower ??= beat.beat + FREE_POWER_BEATS / 2;
    if (beat.beat < this.#nextFreePower) return null;
    this.#nextFreePower = beat.beat + FREE_POWER_BEATS;
    return POWER_MOVES[this.#powerCount++ % POWER_MOVES.length]!;
  }
}
