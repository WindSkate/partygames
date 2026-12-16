import type { FastifyInstance } from 'fastify';
import type { Deps } from '../deps.ts';
import { listGames } from '../games/registry.ts';

export function registerGameRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/api/games', async () => listGames(deps.redis));
}
