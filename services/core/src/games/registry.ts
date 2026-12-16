import type { Redis } from 'ioredis';
import { GameManifestSchema, RedisKeys, type GameManifest } from '@freepotato/protocol';

function parseManifest(raw: string | null): GameManifest | null {
  if (raw === null) return null;
  const parsed = GameManifestSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

/** Manifests that running game services keep alive in Redis. */
export async function listGames(redis: Redis): Promise<GameManifest[]> {
  const keys: string[] = [];
  let cursor = '0';
  do {
    const [next, batch] = await redis.scan(
      cursor,
      'MATCH',
      RedisKeys.gameManifestPattern,
      'COUNT',
      100,
    );
    cursor = next;
    keys.push(...batch);
  } while (cursor !== '0');

  if (keys.length === 0) return [];
  const games = (await redis.mget(keys)).map(parseManifest).filter((game) => game !== null);
  return games.sort((a, b) => a.title.localeCompare(b.title));
}

export async function getGame(redis: Redis, gameId: string): Promise<GameManifest | null> {
  return parseManifest(await redis.get(RedisKeys.gameManifest(gameId)));
}
