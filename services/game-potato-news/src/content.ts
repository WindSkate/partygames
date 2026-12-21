import { readFile } from 'node:fs/promises';
import type { Sql, TransactionSql } from 'postgres';
import {
  NEWS_TUTORIAL_STEPS,
  NewsContentFileSchema,
  mediaUrl,
  type NewsAdminPayload,
  type NewsQuestion,
  type NewsResults,
  type NewsRubric,
  type NewsTutorialStep,
  type NewsTutorialStepId,
  type Speech,
} from '@freepotato/protocol';

/**
 * Interview questions, newspaper sections, reserve words and tutorial steps
 * in the `potato_news` schema, edited in the admin panel.
 */

/** What a game draws from: enabled content only. */
export interface NewsContent {
  /** May contain `{player}`: the name of another random player. */
  questions: string[];
  rubrics: { section: string; leadIn: string | null }[];
  /** Fill hands when the players wrote too little. */
  reserve: string[];
  /** Enabled tutorial steps. */
  tutorial: TutorialStep[];
}

export interface TutorialStep {
  step: NewsTutorialStepId;
  title: string;
  lines: string[];
  /** Read aloud by the site's voice when there is no recording. */
  script: string;
  /** An uploaded recording. */
  recording: Speech | null;
}

/** Asked when every question is switched off, so a game can still run. */
export const FALLBACK_QUESTION = 'Расскажи что-нибудь о себе';

export async function loadContent(sql: Sql): Promise<NewsContent> {
  const [questions, rubrics, reserve, tutorial] = await Promise.all([
    sql<{ text: string }[]>`select text from potato_news.questions where enabled order by id`,
    sql<{ section: string; lead_in: string | null }[]>`
      select section, lead_in from potato_news.rubrics where enabled order by id
    `,
    sql<{ word: string }[]>`select word from potato_news.reserve_words order by word`,
    listTutorial(sql),
  ]);
  return {
    questions: questions.length > 0 ? questions.map((row) => row.text) : [FALLBACK_QUESTION],
    rubrics: rubrics.map((row) => ({ section: row.section, leadIn: row.lead_in })),
    reserve: reserve.map((row) => row.word),
    tutorial: tutorial
      .filter((step) => step.enabled)
      .map((step) => ({
        step: step.step,
        title: step.title,
        lines: step.text.split('\n'),
        script: step.script,
        recording: step.audio
          ? { url: mediaUrl(step.audio.key), durationMs: step.audio.durationMs }
          : null,
      })),
  };
}

/**
 * Imports the seed file once: content deleted in the admin panel stays
 * deleted. Tutorial steps are never deleted, so every missing step is added
 * on each start. True when the content was imported now.
 */
export async function seedContent(sql: Sql, path: string): Promise<boolean> {
  const seed = NewsContentFileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  for (const step of seed.tutorial) {
    await sql`
      insert into potato_news.tutorial_steps (step, title, text, script)
      values (${step.step}, ${step.title}, ${step.text}, ${step.script})
      on conflict (step) do nothing
    `;
  }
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

interface TutorialRow {
  step: NewsTutorialStepId;
  title: string;
  text: string;
  script: string;
  enabled: boolean;
  audio_key: string | null;
  audio_duration_ms: number | null;
  audio_script: string | null;
}

const tutorialColumns = (sql: Sql) =>
  sql`step, title, text, script, enabled, audio_key, audio_duration_ms, audio_script`;

const toTutorialStep = (row: TutorialRow): NewsTutorialStep => ({
  step: row.step,
  title: row.title,
  text: row.text,
  script: row.script,
  enabled: row.enabled,
  audio:
    row.audio_key && row.audio_duration_ms
      ? { key: row.audio_key, durationMs: row.audio_duration_ms, script: row.audio_script ?? '' }
      : null,
});

/** In the order the steps come up in a game. */
export async function listTutorial(sql: Sql): Promise<NewsTutorialStep[]> {
  const rows = await sql<TutorialRow[]>`
    select ${tutorialColumns(sql)} from potato_news.tutorial_steps
  `;
  const order = (step: NewsTutorialStepId) => NEWS_TUTORIAL_STEPS.indexOf(step);
  return rows.map(toTutorialStep).sort((a, b) => order(a.step) - order(b.step));
}

/** A new recording is tied to the script as it is after this change. Null when there is no such step. */
export async function updateTutorialStep(
  sql: Sql,
  change: NewsAdminPayload<'tutorial.update'>,
): Promise<NewsTutorialStep | null> {
  const audio = change.audio;
  const [row] = await sql<TutorialRow[]>`
    update potato_news.tutorial_steps set
      title = coalesce(${change.title ?? null}, title),
      text = coalesce(${change.text ?? null}, text),
      script = coalesce(${change.script ?? null}, script),
      enabled = coalesce(${change.enabled ?? null}, enabled),
      audio_key = ${audio === undefined ? sql`audio_key` : (audio?.key ?? null)},
      audio_duration_ms = ${audio === undefined ? sql`audio_duration_ms` : (audio?.durationMs ?? null)},
      audio_script = ${
        audio === undefined
          ? sql`audio_script`
          : audio === null
            ? null
            : sql`coalesce(${change.script ?? null}, script)`
      },
      updated_at = now()
    where step = ${change.step}
    returning ${tutorialColumns(sql)}
  `;
  return row ? toTutorialStep(row) : null;
}

/** Stores a finished game as an issue of the newspaper; returns its number. */
export async function storeIssue(
  sql: Sql,
  roomCode: string,
  results: NewsResults,
): Promise<number> {
  const [row] = await sql<{ id: string }[]>`
    insert into potato_news.issues (room_code, results)
    values (${roomCode}, ${sql.json(results)})
    returning id::text as id
  `;
  return Number(row?.id);
}
