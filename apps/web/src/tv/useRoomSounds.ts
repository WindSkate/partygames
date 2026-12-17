import { useEffect, useRef } from 'react';
import type { RoomView } from '@freepotato/protocol';
import { playSound } from '../audio/sfx.ts';

/**
 * Platform sounds on the screen: a player joins or leaves, a game starts.
 * Game-specific sounds belong to the game's screen module.
 */
export function useRoomSounds(room: RoomView | null): void {
  const previous = useRef<{ code: string; players: Set<string>; status: string } | null>(null);

  useEffect(() => {
    if (!room) return;
    const players = new Set(room.players.map((player) => player.id));
    const before = previous.current;
    previous.current = { code: room.code, players, status: room.status };
    // Nothing to compare on the first state of this room (or after a reload).
    if (!before || before.code !== room.code) return;

    if (room.status === 'playing' && before.status !== 'playing') {
      playSound('start');
    } else if ([...players].some((id) => !before.players.has(id))) {
      playSound('join');
    } else if ([...before.players].some((id) => !players.has(id))) {
      playSound('leave');
    }
  }, [room]);
}
