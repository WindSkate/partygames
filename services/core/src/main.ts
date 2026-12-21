import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { runMigrations } from '@freepotato/server-kit';
import { config } from './config.ts';
import { createDeps } from './deps.ts';
import { GameAdminRelay } from './games/admin-relay.ts';
import { GameBus } from './games/bus.ts';
import { createNotifier, createRealtime, registerSocketHandlers } from './realtime.ts';
import { RoomService } from './rooms/service.ts';
import { RoomStore } from './rooms/store.ts';
import { registerAdminRoutes } from './routes/admin.ts';
import { registerGameRoutes } from './routes/games.ts';
import { registerHealthRoutes } from './routes/health.ts';
import { registerMascotRoutes } from './routes/mascot.ts';
import { registerMusicRoutes } from './routes/music.ts';

// Behind Caddy: the client address comes from X-Forwarded-For.
const app = Fastify({ logger: { level: config.logLevel }, trustProxy: true });
const deps = createDeps();
const adminRelay = new GameAdminRelay(deps.redis, app.log);

registerHealthRoutes(app, deps);
registerGameRoutes(app, deps);
registerMascotRoutes(app, deps);
registerMusicRoutes(app, deps);
registerAdminRoutes(app, {
  deps,
  relay: adminRelay,
  password: config.admin.password,
  bucket: config.s3.bucket,
});
if (config.admin.usingDevDefault) {
  app.log.warn('ADMIN_PASSWORD is not set: the admin panel uses the development password "admin"');
} else if (!config.admin.password) {
  app.log.warn('ADMIN_PASSWORD is not set: the admin panel is disabled');
}

const migrated = await runMigrations(deps.sql, {
  schema: 'core',
  directory: fileURLToPath(new URL('../migrations', import.meta.url)),
});
if (migrated.length > 0) app.log.info({ migrated }, 'applied database migrations');

await app.ready();

const io = createRealtime(app.server);
const bus = new GameBus(deps.redis, app.log);
const rooms = new RoomService({
  redis: deps.redis,
  sql: deps.sql,
  log: app.log,
  store: new RoomStore(deps.redis),
  bus,
  notifier: createNotifier(io),
});
registerSocketHandlers(io, rooms, app.log);
await bus.listen((event) => rooms.handleGameEvent(event));
await adminRelay.listen();

deps.ensureBucket().catch((error: unknown) => {
  app.log.warn({ err: error }, 'media bucket is not ready yet; will retry on health check');
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await io.close();
  await app.close();
  await bus.close();
  await adminRelay.close();
  await deps.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.port, host: config.host });
