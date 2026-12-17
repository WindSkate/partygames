import { useEffect } from 'react';
import { GameManifestSchema, type MusicTrack, type RoomView } from '@freepotato/protocol';
import { screenAudio } from '../audio/engine.ts';
import { usePolling } from '../lib/usePolling.ts';

/** Admin changes reach the game's manifest at once; the screen catches up within this. */
const MANIFEST_POLL_INTERVAL_MS = 15_000;

/**
 * Plays the game's music on the screen: lobby tracks in the lobby and on the
 * results screen, game tracks while a game runs. Stops when the room is left.
 */
export function useGameMusic(room: RoomView | null): void {
  const gameId = room?.gameId ?? '';
  const manifest = usePolling<unknown>(
    gameId ? `/api/games/${gameId}` : '',
    MANIFEST_POLL_INTERVAL_MS,
  );
  const parsed = GameManifestSchema.safeParse(manifest.data);
  const music = parsed.success ? parsed.data.music : undefined;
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
