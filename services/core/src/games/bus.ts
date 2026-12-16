import type { Redis } from 'ioredis';
import type { FastifyBaseLogger } from 'fastify';
import {
  GameEventSchema,
  RedisChannels,
  type GameCommand,
  type GameEvent,
} from '@freepotato/protocol';

/** Redis pub/sub link between core and game services. */
export class GameBus {
  readonly #publisher: Redis;
  readonly #subscriber: Redis;
  readonly #log: FastifyBaseLogger;

  constructor(redis: Redis, log: FastifyBaseLogger) {
    this.#publisher = redis;
    this.#subscriber = redis.duplicate();
    this.#log = log;
  }

  /** Returns how many game service instances received the command. */
  async send(gameId: string, command: GameCommand): Promise<number> {
    return this.#publisher.publish(RedisChannels.gameCommands(gameId), JSON.stringify(command));
  }

  async listen(handler: (event: GameEvent) => Promise<void>): Promise<void> {
    this.#subscriber.on('message', (_channel: string, message: string) => {
      let event: GameEvent;
      try {
        event = GameEventSchema.parse(JSON.parse(message));
      } catch (error) {
        this.#log.warn({ err: error, message }, 'ignoring malformed game event');
        return;
      }
      handler(event).catch((error: unknown) => {
        this.#log.error({ err: error, event: event.type }, 'game event handler failed');
      });
    });
    await this.#subscriber.subscribe(RedisChannels.gameEvents);
  }

  async close(): Promise<void> {
    await this.#subscriber.quit();
  }
}
