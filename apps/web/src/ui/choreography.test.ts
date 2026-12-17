import { describe, expect, it } from 'vitest';
import type { BeatState } from '../audio/beat.ts';
import { Choreographer, trackPowerMove, type DanceMove, type DancePlan } from './choreography.ts';

const FPS = 30;

interface Run {
  bpm: number;
  beats: number;
  intensity?: (beat: number) => number;
  track?: { id: string; beats: number | null } | null;
  /** A tempo heard (null) instead of given. */
  heardBpm?: number | null;
}

/** Plays `beats` beats at `bpm` and collects every move and the style on each bar. */
function play({ bpm, beats, intensity = () => 1, track = null, heardBpm }: Run) {
  const choreographer = new Choreographer();
  const moves: DanceMove[] = [];
  const styles: DancePlan['style'][] = [];
  const frames = Math.ceil(((beats * 60) / bpm) * FPS);
  for (let frame = 0; frame <= frames; frame++) {
    const beat = (frame / FPS) * (bpm / 60);
    const state: BeatState = {
      beat,
      phase: beat - Math.floor(beat),
      intensity: intensity(beat),
      active: true,
      bpm: heardBpm === undefined ? bpm : heardBpm,
      track,
    };
    const plan = choreographer.update(state);
    if (plan.move && moves.at(-1) !== plan.move) moves.push(plan.move);
    styles.push(plan.style);
  }
  return { moves, styles };
}

const kinds = (moves: DanceMove[]) => moves.map((move) => move.kind);

describe('Choreographer', () => {
  it('ends phrases with hands up, every 4th with a spin, and starts moves on bar starts', () => {
    // 16 phrases of 8 bars, no track: the free power moves come every 64 bars.
    const { moves } = play({ bpm: 120, beats: 16 * 32 });
    const flourishes = moves.filter((move) => move.kind === 'handsUp' || move.kind === 'spin');
    expect(flourishes.length).toBeLessThanOrEqual(16);
    expect(flourishes.filter((move) => move.kind === 'spin')).toHaveLength(4);
    for (const move of flourishes) expect(move.start % 32).toBe(28);
    for (const move of moves) expect(move.start % 4).toBe(0);
  });

  it('raises the hands only while the music is lively', () => {
    const quiet = play({ bpm: 120, beats: 8 * 32, intensity: () => 0.3 });
    expect(kinds(quiet.moves)).not.toContain('handsUp');
    expect(kinds(quiet.moves)).not.toContain('headspin');
    expect(kinds(quiet.moves)).not.toContain('backspin');
  });

  it('does one power move per known track, at its own spot, on a phrase start', () => {
    const track = { id: 'track-42', beats: 400 };
    const { moves } = play({ bpm: 128, beats: 400, track });
    const power = moves.filter((move) => move.kind === 'headspin' || move.kind === 'backspin');
    expect(power).toHaveLength(1);
    const due = trackPowerMove(track.id, track.beats);
    expect(power[0]!.kind).toBe(due.kind);
    expect(power[0]!.start).toBeGreaterThanOrEqual(due.beat);
    expect(power[0]!.start).toBeLessThan(due.beat + 32);
    expect(power[0]!.start % 32).toBe(0);
    // The same track plays the same number on the same spot.
    expect(play({ bpm: 128, beats: 400, track }).moves).toEqual(moves);
  });

  it('waits for a lively phrase when the spot is quiet', () => {
    const track = { id: 'quiet-bridge', beats: 600 };
    const due = trackPowerMove(track.id, track.beats).beat;
    const { moves } = play({
      bpm: 120,
      beats: 600,
      track,
      intensity: (beat) => (beat < due + 64 ? 0.2 : 1),
    });
    const power = moves.filter((move) => move.kind === 'headspin' || move.kind === 'backspin');
    expect(power).toHaveLength(1);
    expect(power[0]!.start).toBeGreaterThanOrEqual(due + 64);
  });

  it('without a known track, does a power move every 64 bars', () => {
    const { moves } = play({ bpm: 120, beats: 64 * 4 * 3, track: null });
    const power = moves.filter((move) => move.kind === 'headspin' || move.kind === 'backspin');
    expect(power.length).toBeGreaterThanOrEqual(2);
    expect(power.length).toBeLessThanOrEqual(3);
    expect(power[1]!.start - power[0]!.start).toBeGreaterThanOrEqual(256);
  });

  it('turns gabber above 160 BPM, with pumps instead of flourishes and no power moves', () => {
    const { moves, styles } = play({ bpm: 175, beats: 16 * 32 });
    expect(styles.slice(FPS)).not.toContain('groove');
    expect(new Set(kinds(moves))).toEqual(new Set(['pump']));
    expect(play({ bpm: 140, beats: 64 }).styles).not.toContain('gabber');
  });

  it('keeps gabber between 150 and 160 BPM once started (no flicker at the edge)', () => {
    const choreographer = new Choreographer();
    const at = (beat: number, bpm: number) =>
      choreographer.update({
        beat,
        phase: beat % 1,
        intensity: 1,
        active: true,
        bpm,
        track: null,
      }).style;
    expect(at(0.1, 165)).toBe('gabber');
    expect(at(4.1, 155)).toBe('gabber');
    expect(at(8.1, 158)).toBe('gabber');
    // A change waits for the next bar.
    expect(at(8.5, 140)).toBe('gabber');
    expect(at(12.1, 140)).toBe('groove');
    expect(at(16.1, 158)).toBe('groove');
  });
});
