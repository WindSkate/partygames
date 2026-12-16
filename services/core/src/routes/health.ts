import type { FastifyInstance } from 'fastify';
import type { HealthResponse } from '@freepotato/protocol';
import type { Deps } from '../deps.ts';

const CHECK_TIMEOUT_MS = 2000;

async function check(probe: () => Promise<unknown>): Promise<'ok' | 'error'> {
  try {
    await Promise.race([
      probe(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS)),
    ]);
    return 'ok';
  } catch {
    return 'error';
  }
}

export function registerHealthRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/api/health', async (_request, reply) => {
    const [postgresStatus, redisStatus, s3Status] = await Promise.all([
      check(() => deps.sql`select 1`),
      check(() => deps.redis.ping()),
      check(() => deps.ensureBucket()),
    ]);
    const dependencies = { postgres: postgresStatus, redis: redisStatus, s3: s3Status };
    const healthy = Object.values(dependencies).every((status) => status === 'ok');
    const body: HealthResponse = { status: healthy ? 'ok' : 'error', dependencies };
    return reply.code(healthy ? 200 : 503).send(body);
  });
}
