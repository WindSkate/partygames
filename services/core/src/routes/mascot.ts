import type { FastifyInstance } from 'fastify';
import type { MascotLines } from '@freepotato/protocol';
import type { Deps } from '../deps.ts';
import { enabledLines } from '../mascot.ts';

/** What the mascot may say in the lobby; the screen polls it. */
export function registerMascotRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/api/mascot/lines', async (): Promise<MascotLines> => ({
    lines: await enabledLines(deps.sql),
  }));
}
