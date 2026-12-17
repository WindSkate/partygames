import { useSyncExternalStore } from 'react';
import { screenAudio, type AudioSnapshot } from './engine.ts';

/** Current sound state of the screen: settings, the track playing, whether sound is blocked. */
export function useScreenAudio(): AudioSnapshot {
  return useSyncExternalStore(screenAudio.subscribe, screenAudio.getSnapshot);
}
