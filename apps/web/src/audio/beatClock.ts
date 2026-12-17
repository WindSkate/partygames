import { BeatTracker, type BeatState } from './beat.ts';
import { screenAudio } from './engine.ts';

const tracker = new BeatTracker();
let lastFrame = -1;

/**
 * The page's beat, shared by every mascot on screen so they move together.
 * Pass the `requestAnimationFrame` timestamp; it updates once per frame.
 */
export function sampleBeat(frameTime: number): BeatState {
  if (frameTime !== lastFrame) {
    lastFrame = frameTime;
    tracker.update(frameTime / 1000, screenAudio.readLevels(), screenAudio.musicClock());
  }
  return tracker.state;
}
