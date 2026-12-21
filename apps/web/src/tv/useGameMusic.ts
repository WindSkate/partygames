import { useEffect } from 'react';
import { GameMusicSchema, type MusicTrack, type RoomView } from '@freepotato/protocol';
import { screenAudio } from '../audio/engine.ts';
import { usePolling } from '../lib/usePolling.ts';

/** Admin changes to the music reach the screen within this. */
const MUSIC_POLL_INTERVAL_MS = 15_000;

/**
 * Plays the music core picks for the room's game (shared tracks, switched per
 * game in the admin panel): lobby tracks in the lobby and on the results
 * screen, game tracks while a game runs. Stops when the room is left.
 */
export function useGameMusic(room: RoomView | null): void {
  const gameId = room?.gameId ?? '';
  const polled = usePolling<unknown>(gameId ? `/api/music/${gameId}` : '', MUSIC_POLL_INTERVAL_MS);
  const parsed = GameMusicSchema.safeParse(polled.data);
  const music = parsed.success ? parsed.data : undefined;
  const mode = room ? (room.status === 'playing' ? 'game' : 'lobby') : null;
  const tracks: MusicTrack[] = mode && music ? music[mode] : [];
  const signature = tracks.map((track) => track.id).join();

  useEffect(() => {
    screenAudio.setMusic(mode, tracks);
    // `tracks` is a new array on every render; its ids are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, signature]);

  useEffect(() => () => screenAudio.setMusic(null, []), []);
}
