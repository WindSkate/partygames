import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { FastifyBaseLogger } from 'fastify';
import {
  GameAdminReplySchema,
  RedisChannels,
  type GameAdminError,
  type GameAdminRequest,
} from '@freepotato/protocol';

export const ADMIN_REQUEST_TIMEOUT_MS = 10_000;

export type RelayResult =
  | { ok: true; result: unknown }
  | { ok: false; error: GameAdminError | 'GAME_NOT_AVAILABLE' | 'TIMEOUT' };

interface Pending {
  resolve: (result: RelayResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Sends admin requests to game services over Redis and waits for their replies. */
export class GameAdminRelay {
  readonly #publisher: Redis;
  readonly #subscriber: Redis;
  readonly #log: FastifyBaseLogger;
  readonly #pending = new Map<string, Pending>();

  constructor(redis: Redis, log: FastifyBaseLogger) {
    this.#publisher = redis;
    this.#subscriber = redis.duplicate();
    this.#log = log;
  }

  async listen(): Promise<void> {
    this.#subscriber.on('message', (_channel: string, message: string) => {
      let reply;
      try {
        reply = GameAdminReplySchema.parse(JSON.parse(message));
      } catch (error) {
        this.#log.warn({ err: error, message }, 'ignoring malformed admin reply');
        return;
      }
      const pending = this.#pending.get(reply.requestId);
      // Replies to other core instances, or arriving after the timeout, are dropped.
      if (!pending) return;
      this.#pending.delete(reply.requestId);
      clearTimeout(pending.timer);
      pending.resolve(
        reply.ok ? { ok: true, result: reply.result } : { ok: false, error: reply.error },
      );
    });
    await this.#subscriber.subscribe(RedisChannels.gameAdminReplies);
  }

  async request(gameId: string, action: string, payload: unknown): Promise<RelayResult> {
    const message: GameAdminRequest = { requestId: randomUUID(), action, payload };
    const result = new Promise<RelayResult>((resolve) => {
      const timer = setTimeout(() => {
        this.#pending.delete(message.requestId);
        resolve({ ok: false, error: 'TIMEOUT' });
      }, ADMIN_REQUEST_TIMEOUT_MS);
      this.#pending.set(message.requestId, { resolve, timer });
    });
    const receivers = await this.#publisher.publish(
      RedisChannels.gameAdmin(gameId),
      JSON.stringify(message),
    );
    if (receivers === 0) {
      const pending = this.#pending.get(message.requestId);
      if (pending) {
        clearTimeout(pending.timer);
        this.#pending.delete(message.requestId);
      }
      return { ok: false, error: 'GAME_NOT_AVAILABLE' };
    }
    return result;
  }

  async close(): Promise<void> {
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: 'TIMEOUT' });
    }
    this.#pending.clear();
    await this.#subscriber.quit();
  }
}
