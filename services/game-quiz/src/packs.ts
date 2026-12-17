import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Sql } from 'postgres';
import { z } from 'zod';
import type { QuizQuestion } from './quiz-game.ts';

export interface PackSummary {
  slug: string;
  title: string;
  questionCount: number;
}

export async function listPacks(sql: Sql): Promise<PackSummary[]> {
  const rows = await sql<{ slug: string; title: string; question_count: number }[]>`
    select p.slug, p.title, count(q.id)::int as question_count
    from quiz.packs p
    join quiz.questions q on q.pack_id = p.id
    group by p.id
    order by p.title
  `;
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    questionCount: row.question_count,
  }));
}

/** Picks `count` random questions of a pack and shuffles each question's options. */
export async function drawQuestions(
  sql: Sql,
  slug: string,
  count: number,
): Promise<QuizQuestion[]> {
  const rows = await sql<{ text: string; options: string[]; correct_index: number }[]>`
    select q.text, q.options, q.correct_index
    from quiz.questions q
    join quiz.packs p on p.id = q.pack_id
    where p.slug = ${slug}
    order by random()
    limit ${count}
  `;
  return rows.map((row) => shuffleOptions(row.text, row.options, row.correct_index));
}

function shuffleOptions(text: string, options: string[], correctIndex: number): QuizQuestion {
  const order = options.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [order[index], order[swap]] = [order[swap]!, order[index]!];
  }
  return {
    text,
    options: order.map((original) => options[original]!),
    correctIndex: order.indexOf(correctIndex),
  };
}

const SeedPackSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  description: z.string().default(''),
  questions: z
    .array(
      z.object({
        text: z.string().min(1),
        options: z.array(z.string().min(1)).length(4),
        correct: z.number().int().min(0).max(3),
      }),
    )
    .min(1),
});

/**
 * Inserts each pack from `directory/*.json` whose slug is not in the database yet.
 * Existing packs are left alone so edits made later are never overwritten.
 */
export async function seedPacks(sql: Sql, directory: string): Promise<string[]> {
  const files = (await readdir(directory)).filter((file) => file.endsWith('.json')).sort();
  const inserted: string[] = [];
  for (const file of files) {
    const pack = SeedPackSchema.parse(JSON.parse(await readFile(join(directory, file), 'utf8')));
    await sql.begin(async (tx) => {
      const [created] = await tx<{ id: string }[]>`
        insert into quiz.packs (slug, title, description)
        values (${pack.slug}, ${pack.title}, ${pack.description})
        on conflict (slug) do nothing
        returning id
      `;
      if (!created) return;
      for (const [position, question] of pack.questions.entries()) {
        await tx`
          insert into quiz.questions (pack_id, position, text, options, correct_index)
          values (${created.id}, ${position}, ${question.text}, ${question.options}, ${question.correct})
        `;
      }
      inserted.push(pack.slug);
    });
  }
  return inserted;
}
