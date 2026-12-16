import { Redis } from 'ioredis';
import {
  GAME_HEARTBEAT_INTERVAL_MS,
  GAME_MANIFEST_TTL_SECONDS,
  GameManifestSchema,
  RedisKeys,
} from '@freepotato/protocol';
import { manifest } from './manifest.ts';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redis = new Redis(redisUrl);
const manifestKey = RedisKeys.gameManifest(manifest.id);
const manifestJson = JSON.stringify(GameManifestSchema.parse(manifest));

/** Keeps the manifest alive in Redis so core lists this game in the catalog. */
async function heartbeat(): Promise<void> {
  try {
    await redis.set(manifestKey, manifestJson, 'EX', GAME_MANIFEST_TTL_SECONDS);
  } catch (error) {
    console.error('[game-quiz] heartbeat failed', error);
  }
}

await heartbeat();
const timer = setInterval(() => void heartbeat(), GAME_HEARTBEAT_INTERVAL_MS);
console.log(`[game-quiz] registered as "${manifest.id}"`);

const shutdown = async () => {
  clearInterval(timer);
  await redis.del(manifestKey).catch(() => {});
  await redis.quit();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
