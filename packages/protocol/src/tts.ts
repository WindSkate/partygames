import { z } from 'zod';

/**
 * Speech for the shared screen, done by `services/tts` for any game: a caller
 * pushes a job to a Redis list, the worker synthesizes it (once ever per text,
 * cached in the media bucket) and publishes the result. Contract:
 * docs/GAME_PROTOCOL.md, "Speech".
 */

export const TtsRedis = {
  /** List of jobs: callers LPUSH a `TtsJob`, the worker BRPOPs it. */
  jobs: 'tts:jobs',
  /** Pub/sub channel of `TtsResult`s. */
  done: 'tts:done',
  /** Exists while the worker runs (refreshed with a TTL). */
  alive: 'tts:alive',
} as const;

/** Longer texts are cut at a word boundary. */
export const TTS_TEXT_MAX_LENGTH = 400;

export const TtsJobSchema = z.object({
  /** Echoed in the result; unique per job. */
  id: z.string().min(1).max(100),
  text: z.string().min(1).max(2000),
  /** Epoch ms; the worker drops the job unanswered after it (a backlog after downtime). */
  expiresAt: z.number().optional(),
});
export type TtsJob = z.infer<typeof TtsJobSchema>;

/** `tts/<sha-256 hex>.mp3`: content-addressed by voice and normalised text, served by `mediaUrl`. */
export const TtsKeySchema = z.string().regex(/^tts\/[a-f0-9]{64}\.mp3$/);

export const TtsResultSchema = z.discriminatedUnion('ok', [
  z.object({
    id: z.string(),
    ok: z.literal(true),
    key: TtsKeySchema,
    durationMs: z.number().int().positive(),
  }),
  z.object({ id: z.string(), ok: z.literal(false), error: z.string() }),
]);
export type TtsResult = z.infer<typeof TtsResultSchema>;

/** Speech ready to play: what a view carries to the screen. */
export const SpeechSchema = z.object({ url: z.string(), durationMs: z.number().int() });
export type Speech = z.infer<typeof SpeechSchema>;

/** Credit the voice wherever it speaks (its licence asks for attribution). */
export const TTS_VOICE_CREDIT =
  'Голос: Piper, модель ruslan на корпусе RUSLAN (Gabdrakhmanov, Garaev, Razinkov), CC BY-NC-SA 4.0';
