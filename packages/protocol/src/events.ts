import { z } from 'zod';
import { PlayerNameSchema, RoomCodeSchema, type RoomView } from './room.ts';

/** Socket.IO events between browsers and core. Every client event is acknowledged. */

export const ErrorCodeSchema = z.enum([
  'INVALID_REQUEST',
  'ROOM_NOT_FOUND',
  'SESSION_NOT_FOUND',
  'NAME_TAKEN',
  'ROOM_FULL',
  'GAME_NOT_AVAILABLE',
  'NOT_ENOUGH_PLAYERS',
  'NOT_ALLOWED',
  'WRONG_STATE',
  'INTERNAL',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export type AckResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: ErrorCode };

export const ScreenCreatePayloadSchema = z.object({ gameId: z.string().min(1) });
export const ScreenAttachPayloadSchema = z.object({
  code: RoomCodeSchema,
  hostToken: z.string().min(1),
});
export const PlayerJoinPayloadSchema = z.object({
  code: RoomCodeSchema,
  name: PlayerNameSchema,
  /** Token of a seat the player left in this room: they come back under the same id. */
  rejoinToken: z.string().min(1).optional(),
});
export const PlayerResumePayloadSchema = z.object({
  code: RoomCodeSchema,
  token: z.string().min(1),
});
export const PlayerRenamePayloadSchema = z.object({ name: PlayerNameSchema });
export const TransferCaptainPayloadSchema = z.object({ playerId: z.string().min(1) });
export const KickPlayerPayloadSchema = z.object({ playerId: z.string().min(1) });
export const UpdateSettingsPayloadSchema = z.object({
  settings: z.record(z.string(), z.unknown()),
});
export const GameInputPayloadSchema = z.object({ payload: z.unknown() });
export const EmptyPayloadSchema = z.object({});

type Payload<S extends z.ZodType> = z.input<S>;
type Ack<T extends object = object> = (result: AckResult<T>) => void;

export interface ClientToServerEvents {
  /** Screen creates a room for a game and becomes its host. */
  'screen:create': (
    payload: Payload<typeof ScreenCreatePayloadSchema>,
    ack: Ack<{ room: RoomView; hostToken: string }>,
  ) => void;
  /** Screen (re)attaches to its room, e.g. after a page reload. */
  'screen:attach': (
    payload: Payload<typeof ScreenAttachPayloadSchema>,
    ack: Ack<{ room: RoomView }>,
  ) => void;
  'player:join': (
    payload: Payload<typeof PlayerJoinPayloadSchema>,
    ack: Ack<{ room: RoomView; playerId: string; token: string }>,
  ) => void;
  /** Player returns to their seat with the token received on join. */
  'player:resume': (
    payload: Payload<typeof PlayerResumePayloadSchema>,
    ack: Ack<{ room: RoomView; playerId: string }>,
  ) => void;
  'player:leave': (payload: Payload<typeof EmptyPayloadSchema>, ack: Ack) => void;
  /** Outside a running game; names stay unique in the room (case-insensitive). */
  'player:rename': (payload: Payload<typeof PlayerRenamePayloadSchema>, ack: Ack) => void;
  /** Captain only. */
  'room:transferCaptain': (payload: Payload<typeof TransferCaptainPayloadSchema>, ack: Ack) => void;
  /** Captain only, outside a running game: removes another player from the room. */
  'room:kick': (payload: Payload<typeof KickPlayerPayloadSchema>, ack: Ack) => void;
  /** Captain or screen, outside a running game. Unknown or invalid values are rejected. */
  'room:updateSettings': (payload: Payload<typeof UpdateSettingsPayloadSchema>, ack: Ack) => void;
  /** Captain or screen. */
  'room:start': (payload: Payload<typeof EmptyPayloadSchema>, ack: Ack) => void;
  /** Captain or screen: stop the game (if any) and return everyone to the lobby. */
  'room:backToLobby': (payload: Payload<typeof EmptyPayloadSchema>, ack: Ack) => void;
  /** Screen only: ends the room for everyone (stops a running game). */
  'room:close': (payload: Payload<typeof EmptyPayloadSchema>, ack: Ack) => void;
  /** Server time in epoch ms, to align countdowns with server deadlines. */
  'clock:sync': (payload: Payload<typeof EmptyPayloadSchema>, ack: Ack<{ now: number }>) => void;
  /** Player input forwarded to the game service as is. */
  'game:input': (payload: Payload<typeof GameInputPayloadSchema>, ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomView) => void;
  /** Game-defined view: the screen view for screens, the personal view for players. */
  'game:view': (view: unknown) => void;
  /** The screen closed the room; its sessions are gone. */
  'room:closed': (payload: { code: string }) => void;
  /** Sent to a player the captain removed; their session is gone. */
  'room:kicked': (payload: { code: string }) => void;
}
