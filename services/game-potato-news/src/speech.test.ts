import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Redis } from 'ioredis';
import { TtsRedis } from '@freepotato/protocol';
import { SpeechClient } from './speech.ts';

const KEY = `tts/${'a'.repeat(64)}.mp3`;

/** Just the two Redis calls the client makes. */
function fakeRedis(alive: boolean) {
  const jobs: { id: string; text: string }[] = [];
  const redis = {
    exists: vi.fn(async () => (alive ? 1 : 0)),
    lpush: vi.fn(async (list: string, job: string) => {
      expect(list).toBe(TtsRedis.jobs);
      jobs.push(JSON.parse(job) as { id: string; text: string });
      return jobs.length;
    }),
  };
  return { redis: redis as unknown as Redis, jobs };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('SpeechClient', () => {
  it('turns a result into a media URL and its duration', async () => {
    const { redis, jobs } = fakeRedis(true);
    const client = new SpeechClient(redis);
    const speech = client.speak('Кот улетел');
    await vi.advanceTimersByTimeAsync(0);
    expect(jobs[0]?.text).toBe('Кот улетел');
    client.handle(JSON.stringify({ id: 'someone-else', ok: true, key: KEY, durationMs: 1 }));
    client.handle(JSON.stringify({ id: jobs[0]?.id, ok: true, key: KEY, durationMs: 2300 }));
    await expect(speech).resolves.toEqual({ url: `/media/${KEY}`, durationMs: 2300 });
  });

  it('gives no speech when the service is not running', async () => {
    const { redis, jobs } = fakeRedis(false);
    await expect(new SpeechClient(redis).speak('Кот')).resolves.toBeNull();
    expect(jobs).toHaveLength(0);
  });

  it('gives no speech when synthesis fails or takes too long', async () => {
    const { redis, jobs } = fakeRedis(true);
    const client = new SpeechClient(redis, 1000);
    const failed = client.speak('Кот');
    const slow = client.speak('Пёс');
    await vi.advanceTimersByTimeAsync(0);
    client.handle(JSON.stringify({ id: jobs[0]?.id, ok: false, error: 'ValueError' }));
    await expect(failed).resolves.toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    await expect(slow).resolves.toBeNull();
  });

  it("takes a shorter timeout for one call, also as the job's expiry", async () => {
    const { redis, jobs } = fakeRedis(true);
    const client = new SpeechClient(redis, 30_000);
    const preview = client.speak('Кот', 500);
    await vi.advanceTimersByTimeAsync(0);
    const job = jobs[0] as unknown as { expiresAt: number };
    expect(job.expiresAt).toBe(Date.now() + 500);
    await vi.advanceTimersByTimeAsync(500);
    await expect(preview).resolves.toBeNull();
  });
});
