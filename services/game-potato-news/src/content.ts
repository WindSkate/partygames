import { readFile } from 'node:fs/promises';
import type { Sql, TransactionSql } from 'postgres';
import {
  NewsContentFileSchema,
  type NewsAdminPayload,
  type NewsQuestion,
  type NewsRubric,
} from '@freepotato/protocol';

/**
 * Interview questions, newspaper sections and reserve words in the
 * `potato_news` schema, edited in the admin panel.
 */

/** What a game draws from: enabled content only. */
export interface NewsContent {
  /** May contain `{player}`: the name of another random player. */
  questions: string[];
  rubrics: { section: string; leadIn: string | null }[];
  /** Fill hands when the players wrote too little. */
  reserve: string[];
}

/** Asked when every question is switched off, so a game can still run. */
export const FALLBACK_QUESTION = 'Расскажи что-нибудь о себе';

export async function loadContent(sql: Sql): Promise<NewsContent> {
  const [questions, rubrics, reserve] = await Promise.all([
    sql<{ text: string }[]>`select text from potato_news.questions where enabled order by id`,
    sql<{ section: string; lead_in: string | null }[]>`
      select section, lead_in from potato_news.rubrics where enabled order by id
    `,
    sql<{ word: string }[]>`select word from potato_news.reserve_words order by word`,
  ]);
  return {
    questions: questions.length > 0 ? questions.map((row) => row.text) : [FALLBACK_QUESTION],
    rubrics: rubrics.map((row) => ({ section: row.section, leadIn: row.lead_in })),
    reserve: reserve.map((row) => row.word),
  };
}

/**
 * Imports the seed file once: content deleted in the admin panel stays
 * deleted. True when it was imported now.
 */
export async function seedContent(sql: Sql, path: string): Promise<boolean> {
  const seed = NewsContentFileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  return sql.begin(async (tx) => {
    const [fresh] = await tx`
      insert into potato_news.seeds (name) values ('content') on conflict do nothing returning name
    `;
    if (!fresh) return false;
    for (const text of seed.questions) {
      await tx`insert into potato_news.questions (text) values (${text})`;
    }
    for (const rubric of seed.rubrics) {
      await tx`
        insert into potato_news.rubrics (section, lead_in) values (${rubric.section}, ${rubric.leadIn})
      `;
    }
    for (const word of new Set(seed.reserve)) {
      await tx`insert into potato_news.reserve_words (word) values (${word})`;
    }
    return true;
  });
}

const questionColumns = (sql: Sql | TransactionSql) => sql`id::text as id, text, enabled`;

export async function listQuestions(sql: Sql): Promise<NewsQuestion[]> {
  return sql<NewsQuestion[]>`
    select ${questionColumns(sql)} from potato_news.questions order by questions.id
  `;
}

/** Adds the texts not in the list yet, in order; returns the added questions. */
export async function createQuestions(sql: Sql, texts: string[]): Promise<NewsQuestion[]> {
  return sql.begin(async (tx) => {
    const existing = new Set(
      (await tx<{ text: string }[]>`select text from potato_news.questions`).map((row) =>
        row.text.toLowerCase(),
      ),
    );
    const added: NewsQuestion[] = [];
    for (const text of texts) {
      if (existing.has(text.toLowerCase())) continue;
      existing.add(text.toLowerCase());
      const [row] = await tx<NewsQuestion[]>`
        insert into potato_news.questions (text) values (${text})
        returning ${questionColumns(tx)}
      `;
      if (row) added.push(row);
    }
    return added;
  });
}

/** Null when there is no such question. */
export async function updateQuestion(
  sql: Sql,
  change: NewsAdminPayload<'questions.update'>,
): Promise<NewsQuestion | null> {
  const [row] = await sql<NewsQuestion[]>`
    update potato_news.questions set
      text = coalesce(${change.text ?? null}, text),
      enabled = coalesce(${change.enabled ?? null}, enabled)
    where id = ${change.id}
    returning ${questionColumns(sql)}
  `;
  return row ?? null;
}

export async function deleteQuestion(sql: Sql, id: string): Promise<boolean> {
  return (await sql`delete from potato_news.questions where id = ${id}`).count > 0;
}

interface RubricRow {
  id: string;
  section: string;
  lead_in: string | null;
  enabled: boolean;
}

const rubricColumns = (sql: Sql) => sql`id::text as id, section, lead_in, enabled`;
const toRubric = (row: RubricRow): NewsRubric => ({
  id: row.id,
  section: row.section,
  leadIn: row.lead_in,
  enabled: row.enabled,
});

export async function listRubrics(sql: Sql): Promise<NewsRubric[]> {
  const rows = await sql<RubricRow[]>`
    select ${rubricColumns(sql)} from potato_news.rubrics order by rubrics.id
  `;
  return rows.map(toRubric);
}

export async function createRubric(
  sql: Sql,
  rubric: { section: string; leadIn: string | null },
): Promise<NewsRubric> {
  const [row] = await sql<RubricRow[]>`
    insert into potato_news.rubrics (section, lead_in) values (${rubric.section}, ${rubric.leadIn})
    returning ${rubricColumns(sql)}
  `;
  if (!row) throw new Error('Rubric insert returned nothing');
  return toRubric(row);
}

/** Null when there is no such section. */
export async function updateRubric(
  sql: Sql,
  change: { id: string; section?: string; leadIn?: string | null; enabled?: boolean },
): Promise<NewsRubric | null> {
  const [row] = await sql<RubricRow[]>`
    update potato_news.rubrics set
      section = coalesce(${change.section ?? null}, section),
      lead_in = ${change.leadIn === undefined ? sql`lead_in` : change.leadIn},
      enabled = coalesce(${change.enabled ?? null}, enabled)
    where id = ${change.id}
    returning ${rubricColumns(sql)}
  `;
  return row ? toRubric(row) : null;
}

export async function deleteRubric(sql: Sql, id: string): Promise<boolean> {
  return (await sql`delete from potato_news.rubrics where id = ${id}`).count > 0;
}

export async function listReserve(sql: Sql): Promise<string[]> {
  const rows = await sql<{ word: string }[]>`
    select word from potato_news.reserve_words order by word
  `;
  return rows.map((row) => row.word);
}

/** Replaces the whole list. */
export async function saveReserve(sql: Sql, words: string[]): Promise<string[]> {
  const unique = [...new Set(words)];
  await sql.begin(async (tx) => {
    await tx`delete from potato_news.reserve_words`;
    for (const word of unique) {
      await tx`insert into potato_news.reserve_words (word) values (${word})`;
    }
  });
  return listReserve(sql);
}
