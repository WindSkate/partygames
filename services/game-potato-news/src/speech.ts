import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  TtsJobSchema,
  TtsRedis,
  TtsResultSchema,
  mediaUrl,
  type Speech,
} from '@freepotato/protocol';

/** Speech that is not ready by then is not waited for any longer. */
export const SPEECH_TIMEOUT_MS = 10_000;

/**
 * Client of the speech service (`services/tts`, see docs/GAME_PROTOCOL.md,
 * "Speech"): pushes jobs to its Redis list and matches the results published
 * on `tts:done`, which the caller subscribes to and passes to `handle`.
 */
export class SpeechClient {
  readonly #redis: Redis;
  readonly #timeoutMs: number;
  readonly #pending = new Map<string, (speech: Speech | null) => void>();

  constructor(redis: Redis, timeoutMs = SPEECH_TIMEOUT_MS) {
    this.#redis = redis;
    this.#timeoutMs = timeoutMs;
  }

  /** Null at once when the service is not running, or later when it fails or is too slow. */
  async speak(text: string): Promise<Speech | null> {
    if ((await this.#redis.exists(TtsRedis.alive)) === 0) return null;
    const id = randomUUID();
    const result = new Promise<Speech | null>((resolve) => {
      const timer = setTimeout(() => finish(null), this.#timeoutMs);
      const finish = (speech: Speech | null) => {
        clearTimeout(timer);
        this.#pending.delete(id);
        resolve(speech);
      };
      this.#pending.set(id, finish);
    });
    const job = TtsJobSchema.parse({ id, text, expiresAt: Date.now() + this.#timeoutMs });
    await this.#redis.lpush(TtsRedis.jobs, JSON.stringify(job));
    return result;
  }

  /** A message from `tts:done`; results of other callers are ignored. */
  handle(message: string): void {
    let data: unknown;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }
    const parsed = TtsResultSchema.safeParse(data);
    if (!parsed.success) return;
    const finish = this.#pending.get(parsed.data.id);
    if (!finish) return;
    finish(
      parsed.data.ok
        ? { url: mediaUrl(parsed.data.key), durationMs: parsed.data.durationMs }
        : null,
    );
  }
}
