import type { Server as HttpServer } from 'node:http';
import type { FastifyBaseLogger } from 'fastify';
import { Server, type Socket } from 'socket.io';
import type { z } from 'zod';
import {
  EmptyPayloadSchema,
  GameInputPayloadSchema,
  KickPlayerPayloadSchema,
  PlayerJoinPayloadSchema,
  PlayerRenamePayloadSchema,
  PlayerResumePayloadSchema,
  ScreenAttachPayloadSchema,
  ScreenCreatePayloadSchema,
  TransferCaptainPayloadSchema,
  UpdateSettingsPayloadSchema,
  type AckResult,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@freepotato/protocol';
import { DomainError, toRoomView, type Actor } from './rooms/domain.ts';
import type { RoomNotifier, RoomService } from './rooms/service.ts';

/** Incoming events are validated at runtime, so the server treats their arguments as unknown. */
type ListenEvents = {
  [Event in keyof ClientToServerEvents]: (payload: unknown, ack: unknown) => void;
};

interface SocketData {
  code?: string;
  role?: 'screen' | 'player';
  playerId?: string;
}

type AppServer = Server<ListenEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type AppSocket = Socket<ListenEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** Socket.IO rooms used for targeted broadcasts. */
const channels = {
  all: (code: string) => `room:${code}`,
  screens: (code: string) => `room:${code}:screens`,
  players: (code: string) => `room:${code}:players`,
  player: (code: string, playerId: string) => `room:${code}:player:${playerId}`,
};

export function createRealtime(httpServer: HttpServer): AppServer {
  return new Server(httpServer, { path: '/ws' });
}

export function createNotifier(io: AppServer): RoomNotifier {
  return {
    roomChanged: (room) => io.to(channels.all(room.code)).emit('room:state', toRoomView(room)),
    screenView: (code, view) => io.to(channels.screens(code)).emit('game:view', view),
    playerView: (code, playerId, view) =>
      io
        .to(playerId ? channels.player(code, playerId) : channels.players(code))
        .emit('game:view', view),
    roomClosed: (code) => {
      io.to(channels.all(code)).emit('room:closed', { code });
      // Per-player channels hold random ids and die with their sockets.
      io.in(channels.all(code)).socketsLeave([
        channels.all(code),
        channels.screens(code),
        channels.players(code),
      ]);
    },
  };
}

function unbind(socket: AppSocket): void {
  const { code, playerId } = socket.data;
  if (code) {
    void socket.leave(channels.all(code));
    void socket.leave(channels.screens(code));
    void socket.leave(channels.players(code));
    if (playerId) void socket.leave(channels.player(code, playerId));
  }
  socket.data = {};
}

function bindScreen(socket: AppSocket, code: string): void {
  unbind(socket);
  socket.data = { code, role: 'screen' };
  void socket.join([channels.all(code), channels.screens(code)]);
}

function bindPlayer(socket: AppSocket, code: string, playerId: string): void {
  unbind(socket);
  socket.data = { code, role: 'player', playerId };
  void socket.join([channels.all(code), channels.players(code), channels.player(code, playerId)]);
}

/** The room and actor this socket is bound to, or SESSION_NOT_FOUND. */
function session(socket: AppSocket): { code: string; actor: Actor } {
  const { code, role, playerId } = socket.data;
  if (code && role === 'screen') return { code, actor: { role: 'screen' } };
  if (code && role === 'player' && playerId) return { code, actor: { role: 'player', playerId } };
  throw new DomainError('SESSION_NOT_FOUND');
}

function playerSession(socket: AppSocket): { code: string; playerId: string } {
  const { code, actor } = session(socket);
  if (actor.role !== 'player') throw new DomainError('NOT_ALLOWED');
  return { code, playerId: actor.playerId };
}

export function registerSocketHandlers(
  io: AppServer,
  service: RoomService,
  log: FastifyBaseLogger,
): void {
  /** Unbinds every tab of a player who is no longer in the room. */
  const dropPlayerSockets = async (code: string, playerId: string) => {
    for (const remote of await io.in(channels.player(code, playerId)).fetchSockets()) {
      const local = io.sockets.sockets.get(remote.id);
      if (local) unbind(local);
    }
  };

  io.on('connection', (socket) => {
    /** Validates the payload, runs the handler and always answers through the ack. */
    const handle = <S extends z.ZodType, R extends object>(
      event: keyof ClientToServerEvents,
      schema: S,
      handler: (payload: z.output<S>) => Promise<R>,
    ) => {
      socket.on(event, (raw: unknown, ack: unknown) => {
        if (typeof ack !== 'function') return;
        const reply = ack as (result: AckResult<R>) => void;
        const parsed = schema.safeParse(raw);
        if (!parsed.success) {
          reply({ ok: false, error: 'INVALID_REQUEST' });
          return;
        }
        handler(parsed.data).then(
          (result) => reply({ ok: true, ...result }),
          (error: unknown) => {
            if (error instanceof DomainError) {
              reply({ ok: false, error: error.code });
            } else {
              log.error({ err: error, event }, 'socket handler failed');
              reply({ ok: false, error: 'INTERNAL' });
            }
          },
        );
      });
    };

    handle('screen:create', ScreenCreatePayloadSchema, async ({ gameId }) => {
      const { room } = await service.createRoom(gameId);
      bindScreen(socket, room.code);
      return { room: toRoomView(room), hostToken: room.hostToken };
    });

    handle('screen:attach', ScreenAttachPayloadSchema, async ({ code, hostToken }) => {
      const { room, view } = await service.attachScreen(code, hostToken);
      bindScreen(socket, code);
      socket.emit('game:view', view);
      return { room: toRoomView(room) };
    });

    handle('player:join', PlayerJoinPayloadSchema, async ({ code, name, rejoinToken }) => {
      const { room, playerId, token } = await service.join(code, name, rejoinToken);
      bindPlayer(socket, code, playerId);
      return { room: toRoomView(room), playerId, token };
    });

    handle('player:resume', PlayerResumePayloadSchema, async ({ code, token }) => {
      const { room, playerId, view } = await service.resume(code, token);
      bindPlayer(socket, code, playerId);
      socket.emit('game:view', view);
      return { room: toRoomView(room), playerId };
    });

    handle('player:leave', EmptyPayloadSchema, async () => {
      const { code, playerId } = playerSession(socket);
      await service.leave(code, playerId);
      await dropPlayerSockets(code, playerId);
      return {};
    });

    handle('room:kick', KickPlayerPayloadSchema, async ({ playerId }) => {
      const { code, actor } = session(socket);
      await service.kick(code, actor, playerId);
      io.to(channels.player(code, playerId)).emit('room:kicked', { code });
      await dropPlayerSockets(code, playerId);
      return {};
    });

    handle('player:rename', PlayerRenamePayloadSchema, async ({ name }) => {
      const { code, playerId } = playerSession(socket);
      await service.rename(code, playerId, name);
      return {};
    });

    handle('room:transferCaptain', TransferCaptainPayloadSchema, async ({ playerId }) => {
      const { code, actor } = session(socket);
      await service.transferCaptain(code, actor, playerId);
      return {};
    });

    handle('room:updateSettings', UpdateSettingsPayloadSchema, async ({ settings }) => {
      const { code, actor } = session(socket);
      await service.updateSettings(code, actor, settings);
      return {};
    });

    handle('clock:sync', EmptyPayloadSchema, async () => ({ now: Date.now() }));

    handle('room:start', EmptyPayloadSchema, async () => {
      const { code, actor } = session(socket);
      await service.start(code, actor);
      return {};
    });

    handle('room:backToLobby', EmptyPayloadSchema, async () => {
      const { code, actor } = session(socket);
      await service.backToLobby(code, actor);
      return {};
    });

    handle('room:close', EmptyPayloadSchema, async () => {
      const { code, actor } = session(socket);
      await service.close(code, actor);
      socket.data = {};
      return {};
    });

    handle('game:input', GameInputPayloadSchema, async ({ payload }) => {
      const { code, playerId } = playerSession(socket);
      await service.input(code, playerId, payload);
      return {};
    });

    socket.on('disconnect', () => {
      const { code, role, playerId } = socket.data;
      if (!code || role !== 'player' || !playerId) return;
      // A player may have several tabs open; they are offline only when the last one closes.
      void io
        .in(channels.player(code, playerId))
        .fetchSockets()
        .then(async (remaining) => {
          if (remaining.length === 0) await service.setPlayerConnected(code, playerId, false);
        })
        .catch((error: unknown) => log.warn({ err: error }, 'failed to mark player offline'));
    });
  });
}
