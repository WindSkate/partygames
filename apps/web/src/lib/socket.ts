import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@freepotato/protocol';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const REQUEST_TIMEOUT_MS = 8000;

let socket: AppSocket | undefined;

/** One shared connection per tab; Socket.IO reconnects it automatically. */
export function getSocket(): AppSocket {
  socket ??= io({ path: '/ws' });
  return socket;
}

type Events = ClientToServerEvents;
type PayloadOf<E extends keyof Events> = Parameters<Events[E]>[0];
type ResultOf<E extends keyof Events> = Parameters<Parameters<Events[E]>[1]>[0];
export type RequestResult<E extends keyof Events> = ResultOf<E> | { ok: false; error: 'TIMEOUT' };

/** Sends an event and resolves with the server's acknowledgement. */
export async function request<E extends keyof Events>(
  event: E,
  payload: PayloadOf<E>,
): Promise<RequestResult<E>> {
  const timed = getSocket().timeout(REQUEST_TIMEOUT_MS) as unknown as {
    emitWithAck(event: string, payload: unknown): Promise<unknown>;
  };
  try {
    return (await timed.emitWithAck(event, payload)) as ResultOf<E>;
  } catch {
    return { ok: false, error: 'TIMEOUT' };
  }
}
