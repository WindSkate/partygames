import { describe, expect, it } from 'vitest';
import { SOUNDS, type Tone } from './sfx.ts';

describe('interface sounds', () => {
  it('are short, audible and not loud', () => {
    for (const [name, tones] of Object.entries(SOUNDS) as [string, Tone[]][]) {
      expect(tones.length, name).toBeGreaterThan(0);
      const end = Math.max(...tones.map((tone) => tone.at + tone.dur));
      expect(end, name).toBeLessThanOrEqual(2);
      // Tones that sound together add up; keep the sum under the music.
      const peak = Math.max(
        ...tones.map((start) =>
          tones
            .filter((tone) => tone.at <= start.at && tone.at + tone.dur > start.at)
            .reduce((sum, tone) => sum + tone.gain, 0),
        ),
      );
      expect(peak, name).toBeLessThanOrEqual(1);
      for (const tone of tones) {
        expect(tone.freq, name).toBeGreaterThanOrEqual(100);
        expect(tone.freq, name).toBeLessThanOrEqual(4000);
        expect(tone.dur, name).toBeGreaterThan(0.03);
      }
    }
  });
});
