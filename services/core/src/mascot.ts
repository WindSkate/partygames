import type { Sql } from 'postgres';
import type { MascotPhrase, MascotPhraseUpdate } from '@freepotato/protocol';

/** The mascot's lobby phrases in core.mascot_phrases. */

interface PhraseRow {
  id: string;
  text: string;
  enabled: boolean;
}

const toPhrase = (row: PhraseRow): MascotPhrase => ({
  id: String(row.id),
  text: row.text,
  enabled: row.enabled,
});

/** Ids are bigints; anything else cannot be one of ours. */
export const isPhraseId = (id: string) => /^[1-9]\d{0,17}$/.test(id);

export async function listPhrases(sql: Sql): Promise<MascotPhrase[]> {
  const rows = await sql<PhraseRow[]>`
    select id::text, text, enabled from core.mascot_phrases order by mascot_phrases.id
  `;
  return rows.map(toPhrase);
}

export async function enabledLines(sql: Sql): Promise<string[]> {
  const rows = await sql<{ text: string }[]>`
    select text from core.mascot_phrases where enabled order by id
  `;
  return rows.map((row) => row.text);
}

export async function createPhrase(sql: Sql, text: string): Promise<MascotPhrase> {
  const [row] = await sql<PhraseRow[]>`
    insert into core.mascot_phrases (text) values (${text})
    returning id::text, text, enabled
  `;
  return toPhrase(row!);
}

/** Null when there is no such phrase. */
export async function updatePhrase(
  sql: Sql,
  id: string,
  change: MascotPhraseUpdate,
): Promise<MascotPhrase | null> {
  const [row] = await sql<PhraseRow[]>`
    update core.mascot_phrases set
      text = coalesce(${change.text ?? null}, text),
      enabled = coalesce(${change.enabled ?? null}, enabled)
    where id = ${id}
    returning id::text, text, enabled
  `;
  return row ? toPhrase(row) : null;
}

/** False when there was no such phrase. */
export async function deletePhrase(sql: Sql, id: string): Promise<boolean> {
  const result = await sql`delete from core.mascot_phrases where id = ${id}`;
  return result.count > 0;
}
