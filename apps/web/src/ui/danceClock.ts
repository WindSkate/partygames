import type { BeatState } from '../audio/beat.ts';
import { sampleBeat } from '../audio/beatClock.ts';
import { screenAudio } from '../audio/engine.ts';
import { Choreographer, type DancePlan } from './choreography.ts';

/** Everything a mascot needs from the music for one frame. */
export interface DanceFrame {
  beat: BeatState;
  plan: DancePlan;
  /** Background music is playing and can be heard (not muted or turned to zero). */
  music: boolean;
  /** The music is faded out for a sound of the game's own, and the sound is not muted. */
  ducked: boolean;
}

/** Where a mascot gets its frames; the dev preview passes its own metronome. */
export type DanceSource = (frameTime: number) => DanceFrame;

const choreographer = new Choreographer();
let lastFrame = -1;
let current: DanceFrame | null = null;

/**
 * The page's dance, shared by every mascot on screen so they move together
 * and a track's power move happens once, whichever screen is showing.
 * Pass the `requestAnimationFrame` timestamp; it updates once per frame.
 */
export const liveDance: DanceSource = (frameTime) => {
  if (frameTime !== lastFrame || !current) {
    lastFrame = frameTime;
    const beat = sampleBeat(frameTime);
    // The beat is heard before the volume (a TV turned down still dances), but
    // the screen's own mute and volume say the music is off: then it rests.
    const { muted, music, ducked } = screenAudio.getSnapshot();
    current = {
      beat,
      plan: choreographer.update(beat),
      music: !muted && music > 0 && screenAudio.musicClock() !== null,
      ducked: !muted && ducked,
    };
  }
  return current;
};
