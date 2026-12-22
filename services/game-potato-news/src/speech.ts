import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  TtsJobSchema,
  TtsRedis,
  TtsResultSchema,
  mediaUrl,
  type Speech,
} from '@freepotato/protocol';

/**
 * Speech that is not ready by then is not waited for any longer. The service
 * takes about 1.5 s a headline, one job at a time, so a round of eight
 * headlines (or another room's round ahead in the queue) needs this long.
 */
export const SPEECH_TIMEOUT_MS = 30_000;

/** An admin preview must answer before core gives up on the reply (10 s). */
export const PREVIEW_SPEECH_TIMEOUT_MS = 8000;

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
  async speak(text: string, timeoutMs = this.#timeoutMs): Promise<Speech | null> {
    if ((await this.#redis.exists(TtsRedis.alive)) === 0) return null;
    const id = randomUUID();
    const result = new Promise<Speech | null>((resolve) => {
      const timer = setTimeout(() => finish(null), timeoutMs);
      const finish = (speech: Speech | null) => {
        clearTimeout(timer);
        this.#pending.delete(id);
        resolve(speech);
      };
      this.#pending.set(id, finish);
    });
    const job = TtsJobSchema.parse({ id, text, expiresAt: Date.now() + timeoutMs });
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
