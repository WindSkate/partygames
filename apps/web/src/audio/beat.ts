import type { AudioLevels, MusicClock } from './engine.ts';

export interface BeatState {
  /** Beats counted so far; the integer part changes on every beat. */
  beat: number;
  /** Position inside the current beat, 0..1 (0 = on the beat). */
  phase: number;
  /** How lively the sound is now, relative to its recent loudest; 0..1. */
  intensity: number;
  /** Something audible is playing. */
  active: boolean;
  /** Tempo: the track's own BPM, else the one heard in the hits; null while unknown. */
  bpm: number | null;
  /** The music track the beats count from (beat 0 is its start), if there is one. */
  track: {
    id: string;
    /** Beats in the whole track, when both its BPM and length are known. */
    beats: number | null;
  } | null;
}

/** Below this energy the room counts as quiet. */
const SILENCE = 0.02;
const DEFAULT_PERIOD = 0.5;
const MIN_PERIOD = 0.3;
const MAX_PERIOD = 1.0;
/** Bass onsets closer than this are one hit. */
const MIN_ONSET_GAP = 0.22;

/** Wraps a beat fraction into [-0.5, 0.5): how far an onset is from the nearest beat. */
const wrap = (value: number) => value - Math.round(value);

/**
 * Follows the beat of whatever is playing, for animations.
 *
 * With a known BPM the beat comes from the track position; bass onsets only
 * nudge the offset (where in the track the first beat falls), like a slow
 * phase-locked loop. Without a BPM, the period is the median gap between
 * recent onsets and a free-running counter is pulled toward each onset.
 */
export class BeatTracker {
  #last = 0;
  #energy = 0;
  #peak = 0.1;
  #bassAverage = 0;
  #lastOnset = -Infinity;
  #gaps: number[] = [];
  #trackId: string | null = null;
  #offset = 0;
  #free = 0;
  #state: BeatState = {
    beat: 0,
    phase: 0,
    intensity: 0,
    active: false,
    bpm: null,
    track: null,
  };

  /** `now` is a monotonic time in seconds, e.g. `performance.now() / 1000`. */
  update(now: number, levels: AudioLevels | null, clock: MusicClock | null): BeatState {
    const dt = Math.min(0.1, Math.max(0, now - this.#last));
    this.#last = now;
    const bass = levels?.bass ?? 0;
    const energy = levels?.energy ?? 0;

    // Loudness: a quick follower, normalised by a slowly falling recent peak.
    const follow = 1 - Math.exp(-dt / 0.12);
    this.#energy += (energy - this.#energy) * follow;
    this.#peak = Math.max(energy, this.#peak * Math.exp(-dt / 8), 0.08);
    const active = this.#energy > SILENCE;
    const intensity = active ? Math.min(1, this.#energy / this.#peak) : 0;

    // A bass hit: well above its own recent average.
    const onset =
      bass > this.#bassAverage * 1.3 + 0.03 && now - this.#lastOnset > MIN_ONSET_GAP && active;
    this.#bassAverage += (bass - this.#bassAverage) * (1 - Math.exp(-dt / 0.6));
    if (onset) {
      const gap = now - this.#lastOnset;
      this.#lastOnset = now;
      // Gaps of two or four beats (a skipped hit) fold back to one beat.
      let folded = gap;
      while (Number.isFinite(folded) && folded > MAX_PERIOD) folded /= 2;
      if (Number.isFinite(folded) && folded >= MIN_PERIOD) {
        this.#gaps = [...this.#gaps.slice(-11), folded];
      }
    }

    let beat: number;
    let bpm: number | null;
    if (clock?.bpm) {
      bpm = clock.bpm;
      if (clock.trackId !== this.#trackId) {
        this.#trackId = clock.trackId;
        this.#offset = 0;
      }
      const raw = (clock.time * clock.bpm) / 60 + this.#offset;
      if (onset) {
        const error = wrap(raw);
        // Hits far from any beat are off-beats or noise: leave them alone.
        if (Math.abs(error) < 0.35) this.#offset -= error * 0.2;
      }
      beat = (clock.time * clock.bpm) / 60 + this.#offset;
      this.#free = beat;
    } else {
      this.#trackId = clock?.trackId ?? null;
      const sorted = [...this.#gaps].sort((a, b) => a - b);
      const heard = sorted.length >= 3 ? sorted[Math.floor(sorted.length / 2)]! : null;
      const period = heard ?? DEFAULT_PERIOD;
      bpm = heard === null ? null : 60 / heard;
      this.#free += dt / period;
      if (onset) this.#free -= wrap(this.#free) * 0.35;
      beat = this.#free;
    }

    const phase = beat - Math.floor(beat);
    const track = clock
      ? {
          id: clock.trackId,
          beats: clock.bpm && clock.duration ? (clock.duration * clock.bpm) / 60 : null,
        }
      : null;
    this.#state = { beat, phase, intensity, active, bpm, track };
    return this.#state;
  }

  get state(): BeatState {
    return this.#state;
  }
}
