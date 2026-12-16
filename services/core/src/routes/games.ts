import type { FastifyInstance } from 'fastify';
import { GameManifestSchema, RedisKeys, type GameManifest } from '@freepotato/protocol';
import type { Deps } from '../deps.ts';

/** Reads the manifests that running game services keep alive in Redis. */
async function listGames(deps: Deps): Promise<GameManifest[]> {
  const keys: string[] = [];
  let cursor = '0';
  do {
    const [next, batch] = await deps.redis.scan(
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
  const values = await deps.redis.mget(keys);
  const games: GameManifest[] = [];
  for (const value of values) {
    if (value === null) continue;
    const parsed = GameManifestSchema.safeParse(JSON.parse(value));
    if (parsed.success) games.push(parsed.data);
  }
  return games.sort((a, b) => a.title.localeCompare(b.title));
}

export function registerGameRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/api/games', async () => listGames(deps));
}
