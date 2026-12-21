import { readFile } from 'node:fs/promises';
import { z } from 'zod';

/**
 * Interview questions, newspaper sections and reserve words. Read from the
 * seed file for now; the admin panel takes over in a later stage.
 */
export const NewsContentSchema = z.object({
  /** May contain `{player}`: the name of another random player. */
  questions: z.array(z.string().trim().min(1).max(100)).min(1),
  rubrics: z.array(
    z.object({
      section: z.string().trim().min(1).max(20),
      leadIn: z.string().trim().min(1).max(40).nullable(),
    }),
  ),
  /** Fill hands when the players wrote too little. */
  reserve: z.array(z.string().trim().toLowerCase().min(1).max(20)),
});
export type NewsContent = z.infer<typeof NewsContentSchema>;

export async function loadContent(path: string): Promise<NewsContent> {
  return NewsContentSchema.parse(JSON.parse(await readFile(path, 'utf8')));
}
