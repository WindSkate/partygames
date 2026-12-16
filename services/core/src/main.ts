import Fastify from 'fastify';
import { config } from './config.ts';
import { createDeps } from './deps.ts';
import { GameBus } from './games/bus.ts';
import { createNotifier, createRealtime, registerSocketHandlers } from './realtime.ts';
import { RoomService } from './rooms/service.ts';
import { RoomStore } from './rooms/store.ts';
import { registerGameRoutes } from './routes/games.ts';
import { registerHealthRoutes } from './routes/health.ts';

const app = Fastify({ logger: { level: config.logLevel } });
const deps = createDeps();

registerHealthRoutes(app, deps);
registerGameRoutes(app, deps);

await app.ready();

const io = createRealtime(app.server);
const bus = new GameBus(deps.redis, app.log);
const rooms = new RoomService({
  redis: deps.redis,
  store: new RoomStore(deps.redis),
  bus,
  notifier: createNotifier(io),
});
registerSocketHandlers(io, rooms, app.log);
await bus.listen((event) => rooms.handleGameEvent(event));

deps.ensureBucket().catch((error: unknown) => {
  app.log.warn({ err: error }, 'media bucket is not ready yet; will retry on health check');
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await io.close();
  await app.close();
  await bus.close();
  await deps.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.port, host: config.host });
