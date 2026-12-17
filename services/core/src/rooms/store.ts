import type { Redis } from 'ioredis';
import { RedisKeys } from '@freepotato/protocol';
import type { Room } from './domain.ts';

/** Rooms expire after this long without any change. */
const ROOM_TTL_SECONDS = 12 * 60 * 60;

const SCREEN_FIELD = 'screen';
const ALL_PLAYERS_FIELD = 'players';
const playerField = (playerId: string) => `player:${playerId}`;

/** Persists rooms and the latest game views in Redis. */
export class RoomStore {
  readonly #redis: Redis;

  constructor(redis: Redis) {
    this.#redis = redis;
  }

  async get(code: string): Promise<Room | null> {
    const raw = await this.#redis.get(RedisKeys.room(code));
    return raw === null ? null : (JSON.parse(raw) as Room);
  }

  /** Stores a new room; returns false if the code is already taken. */
  async create(room: Room): Promise<boolean> {
    const result = await this.#redis.set(
      RedisKeys.room(room.code),
      JSON.stringify(room),
      'EX',
      ROOM_TTL_SECONDS,
      'NX',
    );
    return result === 'OK';
  }

  async save(room: Room): Promise<void> {
    await this.#redis
      .multi()
      .set(RedisKeys.room(room.code), JSON.stringify(room), 'EX', ROOM_TTL_SECONDS)
      .expire(RedisKeys.roomViews(room.code), ROOM_TTL_SECONDS)
      .exec();
  }

  // Latest views are kept so a reloaded screen or a resumed phone sees the current state.

  async setScreenView(code: string, view: unknown): Promise<void> {
    await this.#redis.hset(RedisKeys.roomViews(code), SCREEN_FIELD, JSON.stringify(view));
  }

  /** Without playerId the view replaces every personal view. */
  async setPlayerView(code: string, playerId: string | undefined, view: unknown): Promise<void> {
    const key = RedisKeys.roomViews(code);
    if (playerId) {
      await this.#redis.hset(key, playerField(playerId), JSON.stringify(view));
      return;
    }
    const fields = (await this.#redis.hkeys(key)).filter((field) => field.startsWith('player:'));
    const transaction = this.#redis.multi();
    if (fields.length > 0) transaction.hdel(key, ...fields);
    transaction.hset(key, ALL_PLAYERS_FIELD, JSON.stringify(view));
    await transaction.exec();
  }

  async getScreenView(code: string): Promise<unknown> {
    return parse(await this.#redis.hget(RedisKeys.roomViews(code), SCREEN_FIELD));
  }

  async getPlayerView(code: string, playerId: string): Promise<unknown> {
    const [personal, shared] = await this.#redis.hmget(
      RedisKeys.roomViews(code),
      playerField(playerId),
      ALL_PLAYERS_FIELD,
    );
    return parse(personal ?? shared ?? null);
  }

  async delete(code: string): Promise<void> {
    await this.#redis.del(RedisKeys.room(code), RedisKeys.roomViews(code));
  }

  async clearViews(code: string): Promise<void> {
    await this.#redis.del(RedisKeys.roomViews(code));
  }
}

function parse(raw: string | null): unknown {
  return raw === null ? null : JSON.parse(raw);
}
