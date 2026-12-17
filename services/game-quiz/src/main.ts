import { fileURLToPath } from 'node:url';
import { Redis } from 'ioredis';
import postgres from 'postgres';
import { databaseUrlFromEnv, runMigrations } from '@freepotato/server-kit';
import {
  GAME_HEARTBEAT_INTERVAL_MS,
  GAME_MANIFEST_TTL_SECONDS,
  GameAdminRequestSchema,
  GameCommandSchema,
  GameManifestSchema,
  QuizInputSchema,
  QuizSettingIds,
  RedisChannels,
  RedisKeys,
  type GameAdminReply,
  type GameAdminRequest,
  type GameCommand,
  type GameEvent,
  type GameSettings,
} from '@freepotato/protocol';
import { handleAdminRequest } from './admin.ts';
import { buildManifest } from './manifest.ts';
import { playableMusic } from './music.ts';
import { drawQuestions, listPlayablePacks, seedPacks } from './packs.ts';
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

/** Keeps the manifest (with the current packs and music) alive so core lists the game. */
async function heartbeat(): Promise<void> {
  try {
    const [packs, music] = await Promise.all([listPlayablePacks(sql), playableMusic(sql)]);
    const manifest = GameManifestSchema.parse(buildManifest(packs, music));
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
      if (input.success) games.get(command.roomCode)?.input(command.playerId, input.data);
      return;
    }
  }
}

/** Admin requests from core (packs and music); exactly one reply each. */
async function answerAdmin(request: GameAdminRequest): Promise<void> {
  let reply: GameAdminReply;
  try {
    const { reply: outcome, changed } = await handleAdminRequest(sql, request);
    reply = { requestId: request.requestId, ...outcome };
    // Lobbies see new or edited packs and music right away, not on the next heartbeat.
    if (changed) await heartbeat();
  } catch (error) {
    console.error('[game-quiz] admin request failed', request.action, error);
    reply = { requestId: request.requestId, ok: false, error: 'INTERNAL' };
  }
  await redis.publish(RedisChannels.gameAdminReplies, JSON.stringify(reply));
}

const commandChannel = RedisChannels.gameCommands('quiz');
const adminChannel = RedisChannels.gameAdmin('quiz');

subscriber.on('message', (channel: string, message: string) => {
  let data: unknown;
  try {
    data = JSON.parse(message);
  } catch {
    console.warn('[game-quiz] ignoring non-JSON message', message);
    return;
  }
  if (channel === adminChannel) {
    const request = GameAdminRequestSchema.safeParse(data);
    if (!request.success) {
      console.warn('[game-quiz] ignoring malformed admin request', message);
      return;
    }
    void answerAdmin(request.data);
    return;
  }
  const parsed = GameCommandSchema.safeParse(data);
  if (!parsed.success) {
    console.warn('[game-quiz] ignoring malformed command', message);
    return;
  }
  handle(parsed.data).catch((error: unknown) => {
    console.error('[game-quiz] command failed', parsed.data.type, error);
  });
});
await subscriber.subscribe(commandChannel, adminChannel);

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
