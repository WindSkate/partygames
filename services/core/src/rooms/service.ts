import type { Redis } from 'ioredis';
import type { Sql } from 'postgres';
import type { FastifyBaseLogger } from 'fastify';
import { RedisChannels, type GameCommand, type GameEvent } from '@freepotato/protocol';
import type { GameBus } from '../games/bus.ts';
import { getGame } from '../games/registry.ts';
import { saveGameSession } from '../history.ts';
import * as domain from './domain.ts';
import { DomainError, type Actor, type Room } from './domain.ts';
import { generatePlayerId, generateRoomCode, generateToken } from './ids.ts';
import { KeyedLock } from './lock.ts';
import type { RoomStore } from './store.ts';

const ROOM_CODE_ATTEMPTS = 50;

/** Pushes changes to connected clients; implemented by the realtime gateway. */
export interface RoomNotifier {
  roomChanged(room: Room): void;
  screenView(code: string, view: unknown): void;
  /** Without playerId the view goes to every player. */
  playerView(code: string, playerId: string | undefined, view: unknown): void;
  roomClosed(code: string): void;
}

interface RoomServiceDeps {
  redis: Redis;
  sql: Sql;
  log: FastifyBaseLogger;
  store: RoomStore;
  bus: GameBus;
  notifier: RoomNotifier;
}

/** Room use cases: locking, persistence, game bus and notifications around the pure domain. */
export class RoomService {
  readonly #deps: RoomServiceDeps;
  readonly #lock = new KeyedLock();

  constructor(deps: RoomServiceDeps) {
    this.#deps = deps;
  }

  async createRoom(gameId: string): Promise<{ room: Room }> {
    const game = await getGame(this.#deps.redis, gameId);
    if (!game) throw new DomainError('GAME_NOT_AVAILABLE');
    for (let attempt = 0; attempt < ROOM_CODE_ATTEMPTS; attempt++) {
      const room = domain.createRoom({
        code: generateRoomCode(),
        game,
        hostToken: generateToken(),
        now: Date.now(),
      });
      if (await this.#deps.store.create(room)) return { room };
    }
    throw new Error('Could not allocate a free room code');
  }

  async attachScreen(code: string, hostToken: string): Promise<{ room: Room; view: unknown }> {
    const room = await this.#load(code);
    if (room.hostToken !== hostToken) throw new DomainError('SESSION_NOT_FOUND');
    return { room, view: await this.#deps.store.getScreenView(code) };
  }

  /** `rejoinToken`: the token of a seat this player left, to come back under the same id. */
  async join(
    code: string,
    name: string,
    rejoinToken?: string,
  ): Promise<{ room: Room; playerId: string; token: string }> {
    const token = generateToken();
    const room = await this.#mutate(code, (current) =>
      domain.joinRoom(current, {
        name,
        playerId: generatePlayerId(),
        token,
        now: Date.now(),
        ...(rejoinToken ? { rejoinToken } : {}),
      }),
    );
    return { room, playerId: domain.findPlayerByToken(room, token).id, token };
  }

  async resume(
    code: string,
    token: string,
  ): Promise<{ room: Room; playerId: string; view: unknown }> {
    let playerId = '';
    const room = await this.#mutate(code, (current) => {
      playerId = domain.findPlayerByToken(current, token).id;
      return domain.setConnected(current, playerId, true);
    });
    return { room, playerId, view: await this.#deps.store.getPlayerView(code, playerId) };
  }

  async setPlayerConnected(code: string, playerId: string, connected: boolean): Promise<void> {
    await this.#mutate(code, (room) =>
      room.players.some((player) => player.id === playerId)
        ? domain.setConnected(room, playerId, connected)
        : room,
    );
  }

  async leave(code: string, playerId: string): Promise<void> {
    await this.#mutate(code, (room) => domain.leaveRoom(room, playerId));
  }

  async rename(code: string, playerId: string, name: string): Promise<void> {
    await this.#mutate(code, (room) => domain.renamePlayer(room, playerId, name));
  }

  async transferCaptain(code: string, actor: Actor, targetId: string): Promise<void> {
    await this.#mutate(code, (room) => domain.transferCaptain(room, actor, targetId));
  }

  async updateSettings(code: string, actor: Actor, patch: Record<string, unknown>): Promise<void> {
    await this.#mutate(code, async (current) => {
      const game = await getGame(this.#deps.redis, current.gameId);
      if (!game) throw new DomainError('GAME_NOT_AVAILABLE');
      return domain.updateSettings(current, actor, patch, game.settings);
    });
  }

  async start(code: string, actor: Actor): Promise<void> {
    const room = await this.#mutate(code, async (current) => {
      const game = await getGame(this.#deps.redis, current.gameId);
      if (!game || !(await this.#gameIsRunning(current.gameId))) {
        throw new DomainError('GAME_NOT_AVAILABLE');
      }
      const next = domain.startGame(current, actor, game.settings, Date.now());
      await this.#deps.store.clearViews(code);
      return next;
    });
    // Sent after the status is saved, so the game's first views are not dropped as stale.
    await this.#send(room.gameId, {
      type: 'start',
      roomCode: code,
      players: domain.toPublicPlayers(room),
      settings: room.settings,
    });
  }

  async backToLobby(code: string, actor: Actor): Promise<void> {
    let wasInGame = false;
    const room = await this.#mutate(code, (current) => {
      wasInGame = current.status !== 'lobby';
      return domain.backToLobby(current, actor);
    });
    if (!wasInGame) return;
    await this.#send(room.gameId, { type: 'stop', roomCode: code });
    await this.#deps.store.clearViews(code);
    this.#deps.notifier.screenView(code, null);
    this.#deps.notifier.playerView(code, undefined, null);
  }

  async close(code: string, actor: Actor): Promise<void> {
    domain.assertCanClose(actor);
    await this.#lock.run(code, async () => {
      const room = await this.#load(code);
      await this.#deps.store.delete(code);
      if (room.status === 'playing')
        await this.#send(room.gameId, { type: 'stop', roomCode: code });
    });
    this.#deps.notifier.roomClosed(code);
  }

  async input(code: string, playerId: string, payload: unknown): Promise<void> {
    const room = await this.#load(code);
    if (room.status !== 'playing') throw new DomainError('WRONG_STATE');
    await this.#send(room.gameId, { type: 'input', roomCode: code, playerId, payload });
  }

  async handleGameEvent(event: GameEvent): Promise<void> {
    const room = await this.#deps.store.get(event.roomCode);
    // Views for a room that has left the game are stale and dropped.
    if (!room || room.status === 'lobby') return;
    switch (event.type) {
      case 'screen-view':
        await this.#deps.store.setScreenView(room.code, event.view);
        this.#deps.notifier.screenView(room.code, event.view);
        return;
      case 'player-view':
        await this.#deps.store.setPlayerView(room.code, event.playerId, event.view);
        this.#deps.notifier.playerView(room.code, event.playerId, event.view);
        return;
      case 'finished': {
        let finished: Room | null = null;
        await this.#mutate(room.code, (current) => {
          if (current.status !== 'playing') return current;
          finished = domain.finishGame(current, event.results);
          return finished;
        });
        if (finished) {
          // History is best effort: a database hiccup must not break the room.
          await saveGameSession(this.#deps.sql, finished, event.results).catch((error: unknown) => {
            this.#deps.log.error({ err: error, room: room.code }, 'failed to save game session');
          });
        }
        return;
      }
    }
  }

  async #load(code: string): Promise<Room> {
    const room = await this.#deps.store.get(code);
    if (!room) throw new DomainError('ROOM_NOT_FOUND');
    return room;
  }

  /** Locked read-modify-write; notifies clients and the game about roster changes. */
  #mutate(code: string, change: (room: Room) => Room | Promise<Room>): Promise<Room> {
    return this.#lock.run(code, async () => {
      const room = await this.#load(code);
      const next = await change(room);
      if (next === room) return room;
      await this.#deps.store.save(next);
      this.#deps.notifier.roomChanged(next);
      const rosterChanged =
        JSON.stringify(domain.toPublicPlayers(room)) !==
        JSON.stringify(domain.toPublicPlayers(next));
      if (next.status !== 'lobby' && room.status !== 'lobby' && rosterChanged) {
        await this.#send(next.gameId, {
          type: 'players',
          roomCode: code,
          players: domain.toPublicPlayers(next),
        });
      }
      return next;
    });
  }

  async #gameIsRunning(gameId: string): Promise<boolean> {
    const reply = (await this.#deps.redis.pubsub('NUMSUB', RedisChannels.gameCommands(gameId))) as [
      string,
      number,
    ];
    return Number(reply[1]) > 0;
  }

  async #send(gameId: string, command: GameCommand): Promise<void> {
    await this.#deps.bus.send(gameId, command);
  }
}
