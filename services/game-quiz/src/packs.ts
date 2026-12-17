import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Sql, TransactionSql } from 'postgres';
import {
  QuizPackFileSchema,
  type QuizPack,
  type QuizPackSummary,
  type QuizQuestionData,
} from '@freepotato/protocol';
import type { QuizQuestion } from './quiz-game.ts';

/** A pack offered in the lobby: only packs with at least one question. */
export interface PlayablePack {
  slug: string;
  title: string;
  description: string;
  questionCount: number;
}

export async function listPlayablePacks(sql: Sql): Promise<PlayablePack[]> {
  const rows = await sql<
    { slug: string; title: string; description: string; question_count: number }[]
  >`
    select p.slug, p.title, p.description, count(q.id)::int as question_count
    from quiz.packs p
    join quiz.questions q on q.pack_id = p.id
    group by p.id
    order by p.title
  `;
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    description: row.description,
    questionCount: row.question_count,
  }));
}

interface QuestionRow {
  text: string;
  options: string[];
  correct_index: number;
  image_key: string | null;
  audio_key: string | null;
}

/** Picks `count` random questions of a pack and shuffles each question's options. */
export async function drawQuestions(
  sql: Sql,
  slug: string,
  count: number,
): Promise<QuizQuestion[]> {
  const rows = await sql<QuestionRow[]>`
    select q.text, q.options, q.correct_index, q.image_key, q.audio_key
    from quiz.questions q
    join quiz.packs p on p.id = q.pack_id
    where p.slug = ${slug}
    order by random()
    limit ${count}
  `;
  return rows.map((row) => ({
    ...shuffleOptions(row.options, row.correct_index),
    text: row.text,
    image: row.image_key,
    audio: row.audio_key,
  }));
}

export function shuffleOptions(
  options: string[],
  correctIndex: number,
): { options: string[]; correctIndex: number } {
  const order = options.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [order[index], order[swap]] = [order[swap]!, order[index]!];
  }
  return {
    options: order.map((original) => options[original]!),
    correctIndex: order.indexOf(correctIndex),
  };
}

// ---- Admin: pack management -------------------------------------------------

interface PackRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  question_count: number;
  updated_at: Date;
}

function toSummary(row: PackRow): QuizPackSummary {
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    description: row.description,
    questionCount: row.question_count,
    updatedAt: row.updated_at.toISOString(),
  };
}

const summaryColumns = (sql: Sql | TransactionSql) => sql`
  p.id::text as id, p.slug, p.title, p.description, p.updated_at,
  (select count(*)::int from quiz.questions q where q.pack_id = p.id) as question_count
`;

/** Every pack, including empty drafts, most recently edited first. */
export async function listAllPacks(sql: Sql): Promise<QuizPackSummary[]> {
  const rows = await sql<PackRow[]>`
    select ${summaryColumns(sql)} from quiz.packs p order by p.updated_at desc, p.id desc
  `;
  return rows.map(toSummary);
}

export async function getPack(sql: Sql, id: string): Promise<QuizPack | null> {
  const [pack] = await sql<{ id: string; slug: string; title: string; description: string }[]>`
    select id::text as id, slug, title, description from quiz.packs where id = ${id}
  `;
  if (!pack) return null;
  const questions = await sql<QuestionRow[]>`
    select text, options, correct_index, image_key, audio_key
    from quiz.questions where pack_id = ${id} order by position
  `;
  return {
    ...pack,
    questions: questions.map((row) => ({
      text: row.text,
      options: row.options,
      correct: row.correct_index,
      image: row.image_key,
      audio: row.audio_key,
    })),
  };
}

export interface PackContent {
  title: string;
  description: string;
  questions: QuizQuestionData[];
}

async function insertQuestions(
  tx: TransactionSql,
  packId: string,
  questions: QuizQuestionData[],
): Promise<void> {
  for (const [position, question] of questions.entries()) {
    await tx`
      insert into quiz.questions (pack_id, position, text, options, correct_index, image_key, audio_key)
      values (${packId}, ${position}, ${question.text}, ${question.options}, ${question.correct},
              ${question.image}, ${question.audio})
    `;
  }
}

async function summaryOf(tx: TransactionSql, id: string): Promise<QuizPackSummary> {
  const [row] = await tx<
    PackRow[]
  >`select ${summaryColumns(tx)} from quiz.packs p where p.id = ${id}`;
  if (!row) throw new Error(`Pack ${id} disappeared`);
  return toSummary(row);
}

export function generateSlug(): string {
  return `pack-${randomBytes(5).toString('hex')}`;
}

/** Creates a pack; returns null when `slug` is already taken. */
export async function createPack(
  sql: Sql,
  content: PackContent,
  slug: string = generateSlug(),
): Promise<QuizPackSummary | null> {
  return sql.begin(async (tx) => {
    const [created] = await tx<{ id: string }[]>`
      insert into quiz.packs (slug, title, description)
      values (${slug}, ${content.title}, ${content.description})
      on conflict (slug) do nothing
      returning id::text as id
    `;
    if (!created) return null;
    await insertQuestions(tx, created.id, content.questions);
    return summaryOf(tx, created.id);
  });
}

/** Replaces a pack's content; returns null when there is no such pack. */
export async function savePack(
  sql: Sql,
  id: string,
  content: PackContent,
): Promise<QuizPackSummary | null> {
  return sql.begin(async (tx) => {
    const [updated] = await tx<{ id: string }[]>`
      update quiz.packs
      set title = ${content.title}, description = ${content.description}, updated_at = now()
      where id = ${id}
      returning id::text as id
    `;
    if (!updated) return null;
    await tx`delete from quiz.questions where pack_id = ${id}`;
    await insertQuestions(tx, id, content.questions);
    return summaryOf(tx, id);
  });
}

export async function deletePack(sql: Sql, id: string): Promise<boolean> {
  const deleted = await sql`delete from quiz.packs where id = ${id}`;
  return deleted.count > 0;
}

/**
 * Inserts each pack from `directory/*.json` whose slug is not in the database yet.
 * Existing packs are left alone so edits made later are never overwritten.
 */
export async function seedPacks(sql: Sql, directory: string): Promise<string[]> {
  const files = (await readdir(directory)).filter((file) => file.endsWith('.json')).sort();
  const inserted: string[] = [];
  for (const file of files) {
    const pack = QuizPackFileSchema.parse(
      JSON.parse(await readFile(join(directory, file), 'utf8')),
    );
    if (!pack.slug) throw new Error(`Seed pack ${file} needs a slug`);
    if (await createPack(sql, pack, pack.slug)) inserted.push(pack.slug);
  }
  return inserted;
}
