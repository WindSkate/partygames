import { describe, expect, it } from 'vitest';
import { NEWS_TUTORIAL_STEPS, NewsAdminActions, NewsContentFileSchema } from '@freepotato/protocol';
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

  it('keeps up to three non-empty lines of tutorial text', () => {
    const update = NewsAdminActions['tutorial.update'].payload;
    expect(update.parse({ step: 'vote', text: ' Первая \n\n  Вторая ' })).toEqual({
      step: 'vote',
      text: 'Первая\nВторая',
    });
    expect(update.safeParse({ step: 'vote', text: 'а\nб\nв\nг' }).success).toBe(false);
    expect(update.safeParse({ step: 'vote', text: ' \n ' }).success).toBe(false);
    expect(update.safeParse({ step: 'vote' }).success).toBe(false);
    expect(update.safeParse({ step: 'lunch', enabled: false }).success).toBe(false);
  });

  it('takes an uploaded recording or its removal', () => {
    const update = NewsAdminActions['tutorial.update'].payload;
    const key = `uploads/${'a'.repeat(64)}.mp3`;
    expect(update.safeParse({ step: 'final', audio: { key, durationMs: 5000 } }).success).toBe(
      true,
    );
    expect(update.safeParse({ step: 'final', audio: null }).success).toBe(true);
    expect(
      update.safeParse({ step: 'final', audio: { key: 'https://x/y.mp3', durationMs: 5000 } })
        .success,
    ).toBe(false);
  });

  it('reads the seed file', async () => {
    const seed = NewsContentFileSchema.parse(
      JSON.parse(await readFile(new URL('../seed/content.json', import.meta.url), 'utf8')),
    );
    expect(seed.questions.length).toBeGreaterThanOrEqual(20);
    expect(seed.rubrics.every((rubric) => rubric.section === rubric.section.toUpperCase())).toBe(
      true,
    );
    // Every tutorial step is seeded, in game order.
    expect(seed.tutorial.map((step) => step.step)).toEqual([...NEWS_TUTORIAL_STEPS]);
  });
});
