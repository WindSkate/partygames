import type { Sql } from 'postgres';
import type { GameMusic, QuizMusicRole, QuizTrack } from '@freepotato/protocol';

interface TrackRow {
  id: string;
  title: string;
  media_key: string;
  role: QuizMusicRole;
  enabled: boolean;
  bpm: number | null;
  created_at: Date;
}

const columns = (sql: Sql) => sql`id::text as id, title, media_key, role, enabled, bpm, created_at`;

function toTrack(row: TrackRow): QuizTrack {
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

export async function listTracks(sql: Sql): Promise<QuizTrack[]> {
  const rows = await sql<TrackRow[]>`
    select ${columns(sql)} from quiz.music_tracks order by created_at, id
  `;
  return rows.map(toTrack);
}

/** Enabled tracks by role, as the manifest offers them to the screen. */
export async function playableMusic(sql: Sql): Promise<GameMusic> {
  const music: GameMusic = { lobby: [], game: [] };
  for (const track of await listTracks(sql)) {
    if (!track.enabled) continue;
    music[track.role].push({ id: track.id, title: track.title, key: track.key, bpm: track.bpm });
  }
  return music;
}

export async function createTrack(
  sql: Sql,
  track: { key: string; title: string; role: QuizMusicRole; bpm: number | null },
): Promise<QuizTrack> {
  const [row] = await sql<TrackRow[]>`
    insert into quiz.music_tracks (title, media_key, role, bpm)
    values (${track.title}, ${track.key}, ${track.role}, ${track.bpm})
    returning ${columns(sql)}
  `;
  if (!row) throw new Error('Track insert returned nothing');
  return toTrack(row);
}

/** Applies the given fields; returns null when there is no such track. */
export async function updateTrack(
  sql: Sql,
  id: string,
  changes: { title?: string; role?: QuizMusicRole; enabled?: boolean; bpm?: number | null },
): Promise<QuizTrack | null> {
  const [row] = await sql<TrackRow[]>`
    update quiz.music_tracks set
      title = coalesce(${changes.title ?? null}, title),
      role = coalesce(${changes.role ?? null}, role),
      enabled = coalesce(${changes.enabled ?? null}, enabled),
      bpm = ${changes.bpm === undefined ? sql`bpm` : changes.bpm}
    where id = ${id}
    returning ${columns(sql)}
  `;
  return row ? toTrack(row) : null;
}

export async function deleteTrack(sql: Sql, id: string): Promise<boolean> {
  const deleted = await sql`delete from quiz.music_tracks where id = ${id}`;
  return deleted.count > 0;
}
