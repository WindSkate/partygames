import { useEffect, useState } from 'react';
import type { RoomView } from '@freepotato/protocol';
import { syncClock } from '../lib/clock.ts';
import type { ClientError } from '../lib/errors.ts';
import { session } from '../lib/session.ts';
import { getSocket, request } from '../lib/socket.ts';

export interface RoomSession {
  room: RoomView | null;
  /** Latest game view for this client (screen view or personal player view). */
  view: unknown;
  playerId: string | null;
  connected: boolean;
  error: ClientError | null;
  /** The screen closed the room; the stored session was dropped. */
  closed: boolean;
  /** The captain removed this player; the stored session was dropped. */
  kicked: boolean;
}

/**
 * Attaches this tab to a room as the screen or as a player, and re-attaches after
 * every reconnect (phones drop the connection when they sleep).
 */
export function useRoomSession(role: 'screen' | 'player', code: string): RoomSession {
  const [state, setState] = useState<RoomSession>({
    room: null,
    view: null,
    playerId: null,
    connected: false,
    error: null,
    closed: false,
    kicked: false,
  });

  useEffect(() => {
    const socket = getSocket();
    let active = true;
    const update = (patch: Partial<RoomSession>) => {
      if (active) setState((current) => ({ ...current, ...patch }));
    };

    const attach = async () => {
      const token = role === 'screen' ? session.getHostToken(code) : session.getPlayerToken(code);
      if (!token) {
        update({ error: 'SESSION_NOT_FOUND' });
        return;
      }
      const result =
        role === 'screen'
          ? await request('screen:attach', { code, hostToken: token })
          : await request('player:resume', { code, token });
      if (result.ok) {
        const playerId = 'playerId' in result ? (result.playerId as string) : null;
        update({ room: result.room, playerId, error: null });
        return;
      }
      if (result.error === 'SESSION_NOT_FOUND' || result.error === 'ROOM_NOT_FOUND') {
        if (role === 'screen') session.setHostToken(code, null);
        else session.setPlayerToken(code, null);
      }
      update({ error: result.error });
    };

    const onConnect = () => {
      update({ connected: true });
      void syncClock();
      void attach();
    };
    const onDisconnect = () => update({ connected: false });
    const onRoom = (room: RoomView) => {
      if (room.code === code) update({ room });
    };
    const onView = (view: unknown) => update({ view });
    const onClosed = (payload: { code: string }) => {
      if (payload.code !== code) return;
      if (role === 'screen') session.setHostToken(code, null);
      else session.setPlayerToken(code, null);
      update({ closed: true });
    };
    const onKicked = (payload: { code: string }) => {
      if (payload.code !== code || role !== 'player') return;
      session.setPlayerToken(code, null);
      update({ kicked: true });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoom);
    socket.on('game:view', onView);
    socket.on('room:closed', onClosed);
    socket.on('room:kicked', onKicked);
    if (socket.connected) queueMicrotask(onConnect);

    return () => {
      active = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoom);
      socket.off('game:view', onView);
      socket.off('room:closed', onClosed);
      socket.off('room:kicked', onKicked);
    };
  }, [role, code]);

  return state;
}
