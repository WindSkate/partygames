import { fileURLToPath } from 'node:url';
import { Redis } from 'ioredis';
import postgres from 'postgres';
import { databaseUrlFromEnv, runMigrations } from '@freepotato/server-kit';
import {
  GAME_HEARTBEAT_INTERVAL_MS,
  GAME_MANIFEST_TTL_SECONDS,
  GameCommandSchema,
  GameManifestSchema,
  QuizInputSchema,
  QuizSettingIds,
  RedisChannels,
  RedisKeys,
  type GameCommand,
  type GameEvent,
  type GameSettings,
} from '@freepotato/protocol';
import { buildManifest } from './manifest.ts';
import { drawQuestions, listPacks, seedPacks } from './packs.ts';
import { QuizGame } from './quiz-game.ts';

const log = (message: string, ...details: unknown[]) =>
  console.log(`[game-quiz] ${message}`, ...details);

const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const subscriber = redis.duplicate();
const sql = postgres(databaseUrlFromEnv(), { max: 5, onnotice: () => {} });
const manifestKey = RedisKeys.gameManifest('quiz');

const migrated = await runMigrations(sql, {
  schema: 'quiz',
  directory: fileURLToPath(new URL('../migrations', import.meta.url)),
});
if (migrated.length > 0) log('applied migrations', migrated);
const seeded = await seedPacks(sql, fileURLToPath(new URL('../seed', import.meta.url)));
if (seeded.length > 0) log('seeded packs', seeded);

/** Running games by room code. Kept in memory: a restart ends running games. */
const games = new Map<string, QuizGame>();

/** Keeps the manifest (with the current pack list) alive so core lists the game. */
async function heartbeat(): Promise<void> {
  try {
    const manifest = GameManifestSchema.parse(buildManifest(await listPacks(sql)));
    await redis.set(manifestKey, JSON.stringify(manifest), 'EX', GAME_MANIFEST_TTL_SECONDS);
  } catch (error) {
    console.error('[game-quiz] heartbeat failed', error);
  }
}

/** Events go out in order; a failed publish is logged and does not stop the game. */
let outbox = Promise.resolve();
function publish(events: GameEvent[]): void {
  outbox = outbox
    .then(async () => {
      for (const event of events) {
        await redis.publish(RedisChannels.gameEvents, JSON.stringify(event));
      }
    })
    .catch((error: unknown) => console.error('[game-quiz] failed to publish events', error));
}

async function startGame(command: Extract<GameCommand, { type: 'start' }>): Promise<void> {
  const settings: GameSettings = command.settings as GameSettings;
  const pack = String(settings[QuizSettingIds.pack] ?? '');
  const count = Number(settings[QuizSettingIds.questionCount] ?? 10);
  const durationSeconds = Number(settings[QuizSettingIds.questionDuration] ?? 30);
  const questions = await drawQuestions(sql, pack, count);
  if (questions.length === 0) {
    console.error(
      `[game-quiz] pack "${pack}" has no questions; room ${command.roomCode} not started`,
    );
    return;
  }
  games.get(command.roomCode)?.stop();
  const game = new QuizGame({
    roomCode: command.roomCode,
    players: command.players,
    questions,
    config: {
      durationMs: durationSeconds * 1000,
      speedBonus: settings[QuizSettingIds.speedBonus] !== false,
    },
    emit: (events) => {
      publish(events);
      // A finished game keeps no timers; forget it so long-lived processes do not leak.
      if (events.some((event) => event.type === 'finished')) games.delete(command.roomCode);
    },
  });
  games.set(command.roomCode, game);
  game.start();
}

async function handle(command: GameCommand): Promise<void> {
  switch (command.type) {
    case 'start':
      await startGame(command);
      return;
    case 'stop':
      games.get(command.roomCode)?.stop();
      games.delete(command.roomCode);
      return;
    case 'players':
      games.get(command.roomCode)?.setPlayers(command.players);
      return;
    case 'input': {
      const input = QuizInputSchema.safeParse(command.payload);
      if (input.success) games.get(command.roomCode)?.answer(command.playerId, input.data);
      return;
    }
  }
}

subscriber.on('message', (_channel: string, message: string) => {
  const parsed = GameCommandSchema.safeParse(JSON.parse(message));
  if (!parsed.success) {
    console.warn('[game-quiz] ignoring malformed command', message);
    return;
  }
  handle(parsed.data).catch((error: unknown) => {
    console.error('[game-quiz] command failed', parsed.data.type, error);
  });
});
await subscriber.subscribe(RedisChannels.gameCommands('quiz'));

await heartbeat();
const timer = setInterval(() => void heartbeat(), GAME_HEARTBEAT_INTERVAL_MS);
log('registered as "quiz"');

const shutdown = async () => {
  clearInterval(timer);
  for (const game of games.values()) game.stop();
  await redis.del(manifestKey).catch(() => {});
  await Promise.allSettled([subscriber.quit(), redis.quit(), sql.end({ timeout: 5 })]);
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
