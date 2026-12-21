import type { Sql } from 'postgres';
import type {
  AdminTrack,
  GameManifest,
  GameMusic,
  GameMusicSwitch,
  GameMusicSwitchUpdate,
  MusicRole,
  TrackUpdate,
} from '@freepotato/protocol';

/**
 * The screen's background music, shared by every game: tracks in
 * core.music_tracks and a switch per game in core.game_music.
 */

interface TrackRow {
  id: string;
  title: string;
  media_key: string;
  role: MusicRole;
  enabled: boolean;
  bpm: number | null;
  created_at: Date;
}

const columns = (sql: Sql) => sql`id::text as id, title, media_key, role, enabled, bpm, created_at`;

function toTrack(row: TrackRow): AdminTrack {
  return {
    id: row.id,
    key: row.media_key,
    title: row.title,
    role: row.role,
    enabled: row.enabled,
    bpm: row.bpm,
    createdAt: row.created_at.toISOString(),
  };
}

/** Ids are bigints; anything else cannot be one of ours. */
export const isTrackId = (id: string) => /^[1-9]\d{0,17}$/.test(id);

export async function listTracks(sql: Sql): Promise<AdminTrack[]> {
  const rows = await sql<TrackRow[]>`
    select ${columns(sql)} from core.music_tracks order by created_at, music_tracks.id
  `;
  return rows.map(toTrack);
}

export async function createTrack(
  sql: Sql,
  track: { key: string; title: string; role: MusicRole; bpm: number | null },
): Promise<AdminTrack> {
  const [row] = await sql<TrackRow[]>`
    insert into core.music_tracks (title, media_key, role, bpm)
    values (${track.title}, ${track.key}, ${track.role}, ${track.bpm})
    returning ${columns(sql)}
  `;
  if (!row) throw new Error('Track insert returned nothing');
  return toTrack(row);
}

/** Applies the given fields; null when there is no such track. */
export async function updateTrack(
  sql: Sql,
  id: string,
  change: TrackUpdate,
): Promise<AdminTrack | null> {
  const [row] = await sql<TrackRow[]>`
    update core.music_tracks set
      title = coalesce(${change.title ?? null}, title),
      role = coalesce(${change.role ?? null}, role),
      enabled = coalesce(${change.enabled ?? null}, enabled),
      bpm = ${change.bpm === undefined ? sql`bpm` : change.bpm}
    where id = ${id}
    returning ${columns(sql)}
  `;
  return row ? toTrack(row) : null;
}

/** False when there was no such track. */
export async function deleteTrack(sql: Sql, id: string): Promise<boolean> {
  const deleted = await sql`delete from core.music_tracks where id = ${id}`;
  return deleted.count > 0;
}

interface SwitchRow {
  game_id: string;
  lobby: boolean;
  game: boolean;
}

/**
 * The switches of every running game, and of games that are not running but
 * were switched before; titles come from the manifests. A game without a
 * stored row plays music everywhere.
 */
export async function listSwitches(sql: Sql, games: GameManifest[]): Promise<GameMusicSwitch[]> {
  const rows = await sql<SwitchRow[]>`select game_id, lobby, game from core.game_music`;
  const stored = new Map(rows.map((row) => [row.game_id, row]));
  const switches: GameMusicSwitch[] = games.map((manifest) => ({
    gameId: manifest.id,
    title: manifest.title,
    lobby: stored.get(manifest.id)?.lobby ?? true,
    game: stored.get(manifest.id)?.game ?? true,
  }));
  const running = new Set(games.map((manifest) => manifest.id));
  for (const row of rows) {
    if (!running.has(row.game_id))
      switches.push({ gameId: row.game_id, title: row.game_id, lobby: row.lobby, game: row.game });
  }
  return switches;
}

export async function setSwitch(
  sql: Sql,
  gameId: string,
  change: GameMusicSwitchUpdate,
): Promise<{ lobby: boolean; game: boolean }> {
  await sql`
    insert into core.game_music (game_id, lobby, game)
    values (${gameId}, ${change.lobby}, ${change.game})
    on conflict (game_id) do update set lobby = excluded.lobby, game = excluded.game
  `;
  return change;
}

/** What the screen plays for a game: enabled tracks of the roles the game has switched on. */
export async function gameMusic(sql: Sql, gameId: string): Promise<GameMusic> {
  const [setting] = await sql<SwitchRow[]>`
    select game_id, lobby, game from core.game_music where game_id = ${gameId}
  `;
  const on: Record<MusicRole, boolean> = {
    lobby: setting?.lobby ?? true,
    game: setting?.game ?? true,
  };
  const music: GameMusic = { lobby: [], game: [] };
  for (const track of await listTracks(sql)) {
    if (!track.enabled || !on[track.role]) continue;
    music[track.role].push({ id: track.id, title: track.title, key: track.key, bpm: track.bpm });
  }
  return music;
}
