import type { Sql } from 'postgres';
import type { Room } from './rooms/domain.ts';
import { toPublicPlayers } from './rooms/domain.ts';

/** Stores a finished game in core.game_sessions. */
export async function saveGameSession(sql: Sql, room: Room, results: unknown): Promise<void> {
  await sql`
    insert into core.game_sessions (room_code, game_id, players, settings, results, started_at)
    values (
      ${room.code},
      ${room.gameId},
      ${sql.json(toPublicPlayers(room))},
      ${sql.json(room.settings)},
      ${sql.json(results as Parameters<typeof sql.json>[0])},
      ${new Date(room.startedAt ?? Date.now())}
    )
  `;
}
