import { z } from 'zod';
import { GameSettingSchema } from './games.ts';

/** Room codes avoid letters that are easy to confuse on a TV (I, O, Q). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));

export const PLAYER_NAME_MAX_LENGTH = 16;
export const PlayerNameSchema = z.string().trim().min(1).max(PLAYER_NAME_MAX_LENGTH);

/** Players get one of these colour slots; the web app maps the index to a colour. */
export const PLAYER_COLOR_COUNT = 12;

export const RoomStatusSchema = z.enum(['lobby', 'playing', 'finished']);
export type RoomStatus = z.infer<typeof RoomStatusSchema>;

/** What everyone may know about a player. Secrets such as session tokens never leave core. */
export const PlayerPublicSchema = z.object({
  id: z.string(),
  name: z.string(),
  colorIndex: z.number().int().min(0),
  connected: z.boolean(),
});
export type PlayerPublic = z.infer<typeof PlayerPublicSchema>;

/** Room state broadcast to the screen and to every player. */
export const RoomViewSchema = z.object({
  code: z.string(),
  gameId: z.string(),
  gameTitle: z.string(),
  minPlayers: z.number().int(),
  maxPlayers: z.number().int(),
  status: RoomStatusSchema,
  players: z.array(PlayerPublicSchema),
  captainId: z.string().nullable(),
  /** Setting descriptors of the game and the values chosen for this room. */
  settingDefs: z.array(GameSettingSchema),
  settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
export type RoomView = z.infer<typeof RoomViewSchema>;
