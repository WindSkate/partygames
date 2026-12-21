import { z } from 'zod';
import { MediaKeySchema } from './media.ts';

/**
 * Background music of the shared screen, one library for every game. Core
 * stores the tracks and a switch per game (music in its lobby, music while it
 * runs); the admin panel edits both, the screen asks core what to play.
 */

export const MUSIC_BPM_RANGE = { min: 40, max: 250 } as const;
export const MUSIC_TRACK_TITLE_MAX_LENGTH = 120;

/** `lobby`: the lobby and the results screen; `game`: while a game runs. */
export const MusicRoleSchema = z.enum(['lobby', 'game']);
export type MusicRole = z.infer<typeof MusicRoleSchema>;

const BpmSchema = z.number().min(MUSIC_BPM_RANGE.min).max(MUSIC_BPM_RANGE.max).nullable();

/** One background track; `bpm` lets the screen move in time with it (null when unknown). */
export const MusicTrackSchema = z.object({
  id: z.string(),
  title: z.string(),
  key: MediaKeySchema,
  bpm: BpmSchema,
});
export type MusicTrack = z.infer<typeof MusicTrackSchema>;

/**
 * `GET /api/music/:gameId` (public): what the screen plays for a game. One
 * random `lobby` track at a time in the lobby and on the results screen,
 * `game` tracks shuffled while the game runs. A list is empty when the game
 * has that music switched off or there are no enabled tracks.
 */
export const GameMusicSchema = z.object({
  lobby: z.array(MusicTrackSchema),
  game: z.array(MusicTrackSchema),
});
export type GameMusic = z.infer<typeof GameMusicSchema>;

export const MusicTrackIdSchema = z.string().regex(/^[1-9]\d{0,17}$/);

const TrackTitleSchema = z.string().trim().min(1).max(MUSIC_TRACK_TITLE_MAX_LENGTH);

/** A track as the admin panel sees it; only enabled tracks reach the screen. */
export const AdminTrackSchema = z.object({
  id: MusicTrackIdSchema,
  key: MediaKeySchema,
  title: z.string(),
  role: MusicRoleSchema,
  enabled: z.boolean(),
  bpm: BpmSchema,
  /** ISO timestamp. */
  createdAt: z.string(),
});
export type AdminTrack = z.infer<typeof AdminTrackSchema>;

/** Whether a game plays music in its lobby and while it runs. Both on by default. */
export const GameMusicSwitchSchema = z.object({
  gameId: z.string().regex(/^[a-z0-9-]+$/),
  /** The game's title from its manifest; the id when the game is not running. */
  title: z.string(),
  lobby: z.boolean(),
  game: z.boolean(),
});
export type GameMusicSwitch = z.infer<typeof GameMusicSwitchSchema>;

/** `GET /api/admin/music`: every track, oldest first, and every game's switches. */
export const AdminMusicSchema = z.object({
  tracks: z.array(AdminTrackSchema),
  games: z.array(GameMusicSwitchSchema),
});
export type AdminMusic = z.infer<typeof AdminMusicSchema>;

/**
 * `POST /api/admin/music/tracks`: adds an uploaded file (see
 * `POST /api/admin/media`) as an enabled track; answers with the `AdminTrack`.
 */
export const TrackCreateSchema = z.object({
  key: MediaKeySchema,
  title: TrackTitleSchema,
  role: MusicRoleSchema,
  bpm: BpmSchema.default(null),
});
export type TrackCreate = z.input<typeof TrackCreateSchema>;

/** `PATCH /api/admin/music/tracks/:id`: any of these; answers with the `AdminTrack`. */
export const TrackUpdateSchema = z
  .object({ title: TrackTitleSchema, role: MusicRoleSchema, enabled: z.boolean(), bpm: BpmSchema })
  .partial()
  .refine((change) => Object.keys(change).length > 0);
export type TrackUpdate = z.infer<typeof TrackUpdateSchema>;

/** `PUT /api/admin/music/games/:gameId`: answers with the `GameMusicSwitch`. */
export const GameMusicSwitchUpdateSchema = z.object({ lobby: z.boolean(), game: z.boolean() });
export type GameMusicSwitchUpdate = z.infer<typeof GameMusicSwitchUpdateSchema>;
