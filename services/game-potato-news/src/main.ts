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
  NEWS_GAME_ID,
  NewsInputSchema,
  NewsSettingIds,
  RedisChannels,
  RedisKeys,
  TtsRedis,
  type GameAdminReply,
  type GameAdminRequest,
  type GameCommand,
  type GameEvent,
  type GameSettings,
  type Speech,
} from '@freepotato/protocol';
import { handleAdminRequest } from './admin.ts';
import { loadContent, seedContent, storeIssue } from './content.ts';
import { MANIFEST } from './manifest.ts';
import { NewsGame } from './news-game.ts';
import { PREVIEW_SPEECH_TIMEOUT_MS, SpeechClient } from './speech.ts';

const log = (message: string, ...details: unknown[]) =>
  console.log(`[game-potato-news] ${message}`, ...details);

const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const subscriber = redis.duplicate();
const speech = new SpeechClient(redis);
const manifestKey = RedisKeys.gameManifest(NEWS_GAME_ID);
const manifest = GameManifestSchema.parse(MANIFEST);
const sql = postgres(databaseUrlFromEnv(), { max: 5, onnotice: () => {} });

const migrated = await runMigrations(sql, {
  schema: 'potato_news',
  directory: fileURLToPath(new URL('../migrations', import.meta.url)),
});
if (migrated.length > 0) log('applied migrations', migrated);
if (await seedContent(sql, fileURLToPath(new URL('../seed/content.json', import.meta.url)))) {
  log('seeded content');
}

/**
 * What new games draw from. Only this service edits the content (through
 * admin requests), so it is reloaded after every change.
 */
let content = await loadContent(sql);

/**
 * The site's voice for tutorial scripts, by text. Synthesized ahead (at start,
 * after edits, and on each heartbeat for what is still missing, e.g. while the
 * speech service was down), so a step never waits for it.
 */
const tutorialSpeech = new Map<string, Speech>();
const warming = new Set<string>();
function warmTutorial(): void {
  for (const step of content.tutorial) {
    if (step.recording || tutorialSpeech.has(step.script) || warming.has(step.script)) continue;
    warming.add(step.script);
    speech
      .speak(step.script)
      .then((ready) => {
        if (ready) tutorialSpeech.set(step.script, ready);
      })
      .catch((error: unknown) => console.error('[game-potato-news] tutorial speech failed', error))
      .finally(() => warming.delete(step.script));
  }
}

/** Running games by room code. Kept in memory: a restart ends running games. */
const games = new Map<string, NewsGame>();

/** Keeps the manifest alive so core lists the game. */
async function heartbeat(): Promise<void> {
  warmTutorial();
  try {
    await redis.set(manifestKey, JSON.stringify(manifest), 'EX', GAME_MANIFEST_TTL_SECONDS);
  } catch (error) {
    console.error('[game-potato-news] heartbeat failed', error);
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
    .catch((error: unknown) => console.error('[game-potato-news] failed to publish events', error));
}

/** A setting value within the manifest's range, or the default. */
function seconds(settings: GameSettings, id: string): number {
  const setting = manifest.settings.find((candidate) => candidate.id === id);
  const value = Number(settings[id]);
  if (setting?.type !== 'number') return value;
  return Number.isFinite(value)
    ? Math.min(setting.max, Math.max(setting.min, value))
    : setting.default;
}

function startGame(command: Extract<GameCommand, { type: 'start' }>): void {
  const settings = command.settings as GameSettings;
  games.get(command.roomCode)?.stop();
  const game = new NewsGame({
    roomCode: command.roomCode,
    players: command.players,
    content,
    config: {
      rounds: seconds(settings, NewsSettingIds.rounds),
      interviewMs: seconds(settings, NewsSettingIds.interviewDuration) * 1000,
      layoutMs: seconds(settings, NewsSettingIds.layoutDuration) * 1000,
      voice: settings[NewsSettingIds.voice] !== false,
      tutorial: settings[NewsSettingIds.tutorial] !== false,
    },
    captainId: command.captainId,
    speak: (text) => speech.speak(text),
    cachedSpeech: (text) => tutorialSpeech.get(text) ?? null,
    archive: (results) => storeIssue(sql, command.roomCode, results),
    emit: (events) => {
      publish(events);
      // A finished game keeps no timers; forget it so long-lived processes do not leak.
      if (events.some((event) => event.type === 'finished')) games.delete(command.roomCode);
    },
  });
  games.set(command.roomCode, game);
  game.start();
}

function handle(command: GameCommand): void {
  switch (command.type) {
    case 'start':
      startGame(command);
      return;
    case 'stop':
      games.get(command.roomCode)?.stop();
      games.delete(command.roomCode);
      return;
    case 'players':
      games.get(command.roomCode)?.setPlayers(command.players, command.captainId);
      return;
    case 'input': {
      const input = NewsInputSchema.safeParse(command.payload);
      if (input.success) games.get(command.roomCode)?.input(command.playerId, input.data);
      return;
    }
  }
}

/** Admin requests from core (the game's content and tutorial); exactly one reply each. */
async function answerAdmin(request: GameAdminRequest): Promise<void> {
  let reply: GameAdminReply;
  try {
    const { reply: outcome, changed } = await handleAdminRequest(sql, request, {
      speak: async (text) =>
        tutorialSpeech.get(text) ?? (await speech.speak(text, PREVIEW_SPEECH_TIMEOUT_MS)),
    });
    reply = { requestId: request.requestId, ...outcome };
    if (changed) {
      content = await loadContent(sql);
      warmTutorial();
    }
  } catch (error) {
    console.error('[game-potato-news] admin request failed', request.action, error);
    reply = { requestId: request.requestId, ok: false, error: 'INTERNAL' };
  }
  await redis.publish(RedisChannels.gameAdminReplies, JSON.stringify(reply));
}

const commandChannel = RedisChannels.gameCommands(NEWS_GAME_ID);
const adminChannel = RedisChannels.gameAdmin(NEWS_GAME_ID);

subscriber.on('message', (channel: string, message: string) => {
  if (channel === TtsRedis.done) {
    speech.handle(message);
    return;
  }
  let data: unknown;
  try {
    data = JSON.parse(message);
  } catch {
    console.warn('[game-potato-news] ignoring non-JSON message', message);
    return;
  }
  if (channel === adminChannel) {
    const request = GameAdminRequestSchema.safeParse(data);
    if (!request.success) {
      console.warn('[game-potato-news] ignoring malformed admin request', message);
      return;
    }
    void answerAdmin(request.data);
    return;
  }
  const parsed = GameCommandSchema.safeParse(data);
  if (!parsed.success) {
    console.warn('[game-potato-news] ignoring malformed command', message);
    return;
  }
  try {
    handle(parsed.data);
  } catch (error) {
    console.error('[game-potato-news] command failed', parsed.data.type, error);
  }
});
await subscriber.subscribe(commandChannel, adminChannel, TtsRedis.done);

await heartbeat();
const timer = setInterval(() => void heartbeat(), GAME_HEARTBEAT_INTERVAL_MS);
log(`registered as "${NEWS_GAME_ID}"`);

const shutdown = async () => {
  clearInterval(timer);
  for (const game of games.values()) game.stop();
  await redis.del(manifestKey).catch(() => {});
  await Promise.allSettled([subscriber.quit(), redis.quit(), sql.end({ timeout: 5 })]);
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
