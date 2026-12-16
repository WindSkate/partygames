import { z } from 'zod';
import { PlayerPublicSchema } from './room.ts';

/**
 * Messages between core and game services over Redis pub/sub, as JSON.
 * See docs/GAME_PROTOCOL.md for the full contract.
 */

export const RedisChannels = {
  /** core → one game service. */
  gameCommands: (gameId: string) => `games:${gameId}:commands`,
  /** every game service → core. */
  gameEvents: 'games:events',
} as const;

const roomCode = z.string();

export const GameCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('start'),
    roomCode,
    players: z.array(PlayerPublicSchema),
    settings: z.record(z.string(), z.unknown()),
  }),
  z.object({ type: z.literal('stop'), roomCode }),
  /** Roster changed during a game: join, leave, disconnect or reconnect. */
  z.object({ type: z.literal('players'), roomCode, players: z.array(PlayerPublicSchema) }),
  z.object({ type: z.literal('input'), roomCode, playerId: z.string(), payload: z.unknown() }),
]);
export type GameCommand = z.infer<typeof GameCommandSchema>;

export const GameEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('screen-view'), roomCode, view: z.unknown() }),
  /** Without playerId the view goes to every player and replaces their personal views. */
  z.object({
    type: z.literal('player-view'),
    roomCode,
    playerId: z.string().optional(),
    view: z.unknown(),
  }),
  z.object({ type: z.literal('finished'), roomCode, results: z.unknown() }),
]);
export type GameEvent = z.infer<typeof GameEventSchema>;
