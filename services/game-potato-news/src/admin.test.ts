import { describe, expect, it } from 'vitest';
import { NewsAdminActions, NewsContentFileSchema } from '@freepotato/protocol';
import { readFile } from 'node:fs/promises';

describe('Potato News admin payloads', () => {
  it('stores sections in upper case and an empty lead-in as none', () => {
    expect(
      NewsAdminActions['rubrics.create'].payload.parse({ section: ' наука ', leadIn: '  ' }),
    ).toEqual({ section: 'НАУКА', leadIn: null });
  });

  it('refuses an update that changes nothing', () => {
    expect(NewsAdminActions['questions.update'].payload.safeParse({ id: '3' }).success).toBe(false);
    expect(
      NewsAdminActions['questions.update'].payload.safeParse({ id: '3', enabled: false }).success,
    ).toBe(true);
  });

  it('accepts only single words as reserve words', () => {
    const save = NewsAdminActions['reserve.save'].payload;
    expect(save.parse({ words: ['Кое-Что'] })).toEqual({ words: ['кое-что'] });
    expect(save.safeParse({ words: ['два слова'] }).success).toBe(false);
  });

  it('reads the seed file', async () => {
    const seed = NewsContentFileSchema.parse(
      JSON.parse(await readFile(new URL('../seed/content.json', import.meta.url), 'utf8')),
    );
    expect(seed.questions.length).toBeGreaterThanOrEqual(20);
    expect(seed.rubrics.every((rubric) => rubric.section === rubric.section.toUpperCase())).toBe(
      true,
    );
  });
});
