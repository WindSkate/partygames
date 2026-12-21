import type { FastifyInstance } from 'fastify';
import type { Deps } from '../deps.ts';
import { gameMusic } from '../music.ts';

/** What the screen plays for a room's game; the screen polls it. */
export function registerMusicRoutes(app: FastifyInstance, deps: Deps): void {
  app.get<{ Params: { gameId: string } }>('/api/music/:gameId', async (request, reply) => {
    const { gameId } = request.params;
    if (!/^[a-z0-9-]+$/.test(gameId)) return reply.code(404).send({ error: 'NOT_FOUND' });
    return gameMusic(deps.sql, gameId);
  });
}
