import { describe, expect, it } from 'vitest';
import { BeatTracker } from './beat.ts';

const FPS = 60;

/** Bass is loud for a few frames from every hit, quiet otherwise. */
function levels(framesSinceHit: number) {
  const bass = framesSinceHit < 4 ? 0.8 : 0.1;
  return { bass, energy: bass * 0.6 + 0.1 };
}

const distanceToBeat = (beat: number) => Math.abs(beat - Math.round(beat));

describe('BeatTracker', () => {
  it('locks onto the beats of a track with a known BPM that does not start on a beat', () => {
    const tracker = new BeatTracker();
    const beatFrames = 30; // 120 BPM
    const firstHit = 10; // the beats sit a third of a beat after the track start
    const errors: number[] = [];
    for (let frame = 0; frame < FPS * 20; frame++) {
      const time = frame / FPS;
      const sinceHit = (((frame - firstHit) % beatFrames) + beatFrames) % beatFrames;
      const state = tracker.update(time, levels(sinceHit), {
        trackId: 'a',
        time,
        duration: null,
        bpm: 120,
      });
      if (frame > FPS * 15 && sinceHit === 0) errors.push(distanceToBeat(state.beat));
    }
    expect(errors.length).toBeGreaterThan(5);
    expect(Math.max(...errors)).toBeLessThan(0.08);
  });

  it('finds the period from the hits when the BPM is unknown', () => {
    const tracker = new BeatTracker();
    const beatFrames = 36; // 100 BPM
    const beatsAt: number[] = [];
    for (let frame = 0; frame < FPS * 20; frame++) {
      const state = tracker.update(frame / FPS, levels(frame % beatFrames), null);
      if (frame > FPS * 15 && frame % beatFrames === 0) beatsAt.push(state.beat);
    }
    expect(beatsAt.length).toBeGreaterThan(5);
    for (const beat of beatsAt) expect(distanceToBeat(beat)).toBeLessThan(0.12);
    // One beat per hit: the counter advances by about one between hits.
    for (let i = 1; i < beatsAt.length; i++) {
      expect(beatsAt[i]! - beatsAt[i - 1]!).toBeGreaterThan(0.85);
      expect(beatsAt[i]! - beatsAt[i - 1]!).toBeLessThan(1.15);
    }
  });

  it('is calm in silence', () => {
    const tracker = new BeatTracker();
    let state = tracker.update(0, null, null);
    for (let frame = 1; frame < FPS * 2; frame++) {
      state = tracker.update(frame / FPS, { bass: 0, energy: 0 }, null);
    }
    expect(state).toMatchObject({ active: false, intensity: 0 });
  });
});
