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
  /** core → one game service: admin requests (content management). */
  gameAdmin: (gameId: string) => `games:${gameId}:admin`,
  /** every game service → core: replies to admin requests. */
  gameAdminReplies: 'games:admin-replies',
} as const;

const roomCode = z.string();

/** Absent from an older core: no captain. */
const captainId = z.string().nullable().default(null);

export const GameCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('start'),
    roomCode,
    players: z.array(PlayerPublicSchema),
    /** The player who runs the room; null when nobody is present. */
    captainId: captainId,
    settings: z.record(z.string(), z.unknown()),
  }),
  z.object({ type: z.literal('stop'), roomCode }),
  /** Roster or captain changed during a game: join, leave, disconnect, reconnect, handover. */
  z.object({
    type: z.literal('players'),
    roomCode,
    players: z.array(PlayerPublicSchema),
    captainId: captainId,
  }),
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

/**
 * Request/reply over pub/sub for the admin panel. A game handles the actions
 * it knows (validating `payload`) and publishes exactly one reply with the
 * same `requestId`; core waits for it with a timeout.
 */
export const GameAdminRequestSchema = z.object({
  requestId: z.string().min(1),
  action: z.string(),
  payload: z.unknown().optional(),
});
export type GameAdminRequest = z.infer<typeof GameAdminRequestSchema>;

export const GameAdminErrorSchema = z.enum(['INVALID_REQUEST', 'NOT_FOUND', 'INTERNAL']);
export type GameAdminError = z.infer<typeof GameAdminErrorSchema>;

export const GameAdminReplySchema = z.discriminatedUnion('ok', [
  z.object({ requestId: z.string(), ok: z.literal(true), result: z.unknown() }),
  z.object({ requestId: z.string(), ok: z.literal(false), error: GameAdminErrorSchema }),
]);
export type GameAdminReply = z.infer<typeof GameAdminReplySchema>;
