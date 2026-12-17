import type { FastifyInstance } from 'fastify';
import type { Deps } from '../deps.ts';
import { getGame, listGames } from '../games/registry.ts';

export function registerGameRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/api/games', async () => listGames(deps.redis));

  /** One manifest; the screen polls it for the game's current music. */
  app.get<{ Params: { gameId: string } }>('/api/games/:gameId', async (request, reply) => {
    const { gameId } = request.params;
    const game = /^[a-z0-9-]+$/.test(gameId) ? await getGame(deps.redis, gameId) : null;
    if (!game) return reply.code(404).send({ error: 'GAME_NOT_AVAILABLE' });
    return game;
  });
}
