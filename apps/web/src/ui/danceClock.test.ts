import { afterEach, describe, expect, it, vi } from 'vitest';
import { screenAudio, type AudioSnapshot } from '../audio/engine.ts';
import { liveDance } from './danceClock.ts';

const snapshot = (change: Partial<AudioSnapshot>): AudioSnapshot => ({
  muted: false,
  music: 0.6,
  effects: 0.9,
  blocked: false,
  track: null,
  ducked: false,
  ...change,
});

let frame = 0;
/** One frame of the live dance with the screen's sound set up as given. */
function frameWith(change: Partial<AudioSnapshot>) {
  vi.spyOn(screenAudio, 'getSnapshot').mockReturnValue(snapshot(change));
  vi.spyOn(screenAudio, 'musicClock').mockReturnValue({
    trackId: 'track',
    time: 10,
    duration: 120,
    bpm: 120,
  });
  frame += 16;
  return liveDance(frame);
}

describe('liveDance', () => {
  afterEach(() => vi.restoreAllMocks());

  it('hears the music while it plays', () => {
    expect(frameWith({}).music).toBe(true);
  });

  it('rests when the screen is muted or the music turned to zero', () => {
    expect(frameWith({ muted: true }).music).toBe(false);
    expect(frameWith({ music: 0 }).music).toBe(false);
  });

  it('does not listen for a question sound nobody hears', () => {
    expect(frameWith({ ducked: true }).ducked).toBe(true);
    expect(frameWith({ ducked: true, muted: true }).ducked).toBe(false);
  });
});
