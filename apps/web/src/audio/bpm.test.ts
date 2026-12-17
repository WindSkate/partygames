import { describe, expect, it } from 'vitest';
import { estimateBpm } from './bpm.ts';

const RATE = 22_050;

/** A kick-like thump on every beat, an off-beat hat, and a little noise. */
function beatTrack(bpm: number, seconds: number, seed = 1): Float32Array {
  const samples = new Float32Array(RATE * seconds);
  let state = seed;
  const noise = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 1_073_741_824 - 1;
  };
  const beat = (60 / bpm) * RATE;
  for (let i = 0; i < samples.length; i++) samples[i] = noise() * 0.02;
  for (let start = 0; start < samples.length; start += beat) {
    const at = Math.round(start);
    for (let i = 0; i < RATE * 0.12 && at + i < samples.length; i++) {
      samples[at + i]! += Math.sin((2 * Math.PI * 60 * i) / RATE) * Math.exp(-i / (RATE * 0.03));
    }
    const off = Math.round(start + beat / 2);
    for (let i = 0; i < RATE * 0.02 && off + i < samples.length; i++) {
      samples[off + i]! += noise() * 0.2 * Math.exp(-i / (RATE * 0.005));
    }
  }
  return samples;
}

/** Only a distorted kick on every beat, as in gabber. */
function kickTrack(bpm: number, seconds: number): Float32Array {
  const samples = new Float32Array(RATE * seconds);
  const beat = (60 / bpm) * RATE;
  for (let start = 0; start < samples.length; start += beat) {
    const at = Math.round(start);
    for (let i = 0; i < RATE * 0.15 && at + i < samples.length; i++) {
      const tone = Math.sin((2 * Math.PI * 55 * i) / RATE) * 3;
      samples[at + i]! += Math.tanh(tone) * Math.exp(-i / (RATE * 0.05));
    }
  }
  return samples;
}

describe('estimateBpm', () => {
  it.each([90, 100, 120, 128, 140])('finds %d BPM', (bpm) => {
    const estimate = estimateBpm(beatTrack(bpm, 30), RATE);
    expect(estimate).not.toBeNull();
    expect(Math.abs((estimate ?? 0) - bpm)).toBeLessThan(1);
  });

  // Fast four-on-the-floor (gabber, hardcore) must not be halved by the pull toward 120.
  it.each([165, 175, 190])('finds fast %d BPM, not half of it', (bpm) => {
    const estimate = estimateBpm(kickTrack(bpm, 30), RATE);
    expect(estimate).not.toBeNull();
    expect(Math.abs((estimate ?? 0) - bpm)).toBeLessThan(1.5);
  });

  it('keeps a slow beat with an off-beat hat slow', () => {
    const estimate = estimateBpm(beatTrack(85, 30), RATE);
    expect(Math.abs((estimate ?? 0) - 85)).toBeLessThan(1);
  });

  it('gives up on silence and on very short clips', () => {
    expect(estimateBpm(new Float32Array(RATE * 20), RATE)).toBeNull();
    expect(estimateBpm(beatTrack(120, 2), RATE)).toBeNull();
  });
});
