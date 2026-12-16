import { Redis } from 'ioredis';
import {
  GAME_HEARTBEAT_INTERVAL_MS,
  GAME_MANIFEST_TTL_SECONDS,
  GameCommandSchema,
  GameManifestSchema,
  QuizInputSchema,
  RedisChannels,
  RedisKeys,
  type GameCommand,
  type GameEvent,
} from '@freepotato/protocol';
import { manifest } from './manifest.ts';
import { TapRace } from './tap-race.ts';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redis = new Redis(redisUrl);
const subscriber = redis.duplicate();
const manifestKey = RedisKeys.gameManifest(manifest.id);
const manifestJson = JSON.stringify(GameManifestSchema.parse(manifest));

/** Running games by room code. Kept in memory: a restart ends running games. */
const games = new Map<string, TapRace>();

/** Keeps the manifest alive in Redis so core lists this game in the catalog. */
async function heartbeat(): Promise<void> {
  try {
    await redis.set(manifestKey, manifestJson, 'EX', GAME_MANIFEST_TTL_SECONDS);
  } catch (error) {
    console.error('[game-quiz] heartbeat failed', error);
  }
}

async function publish(events: GameEvent[]): Promise<void> {
  for (const event of events) {
    await redis.publish(RedisChannels.gameEvents, JSON.stringify(event));
  }
}

function handle(command: GameCommand): GameEvent[] {
  switch (command.type) {
    case 'start': {
      const game = new TapRace(command.roomCode, command.players);
      games.set(command.roomCode, game);
      return game.snapshot();
    }
    case 'stop':
      games.delete(command.roomCode);
      return [];
    case 'players':
      return games.get(command.roomCode)?.setPlayers(command.players) ?? [];
    case 'input': {
      const input = QuizInputSchema.safeParse(command.payload);
      if (!input.success) return [];
      return games.get(command.roomCode)?.tap(command.playerId) ?? [];
    }
  }
}

subscriber.on('message', (_channel: string, message: string) => {
  const parsed = GameCommandSchema.safeParse(JSON.parse(message));
  if (!parsed.success) {
    console.warn('[game-quiz] ignoring malformed command', message);
    return;
  }
  publish(handle(parsed.data)).catch((error: unknown) => {
    console.error('[game-quiz] failed to publish events', error);
  });
});
await subscriber.subscribe(RedisChannels.gameCommands(manifest.id));

await heartbeat();
const timer = setInterval(() => void heartbeat(), GAME_HEARTBEAT_INTERVAL_MS);
console.log(`[game-quiz] registered as "${manifest.id}"`);

const shutdown = async () => {
  clearInterval(timer);
  await redis.del(manifestKey).catch(() => {});
  await Promise.allSettled([subscriber.quit(), redis.quit()]);
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
