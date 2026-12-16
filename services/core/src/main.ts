import Fastify from 'fastify';
import { config } from './config.ts';
import { createDeps } from './deps.ts';
import { createRealtime } from './realtime.ts';
import { registerGameRoutes } from './routes/games.ts';
import { registerHealthRoutes } from './routes/health.ts';

const app = Fastify({ logger: { level: config.logLevel } });
const deps = createDeps();

registerHealthRoutes(app, deps);
registerGameRoutes(app, deps);

await app.ready();
const io = createRealtime(app.server, app.log);

deps.ensureBucket().catch((error: unknown) => {
  app.log.warn({ err: error }, 'media bucket is not ready yet; will retry on health check');
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await io.close();
  await app.close();
  await deps.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.port, host: config.host });
