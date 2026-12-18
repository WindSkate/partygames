import { describe, expect, it } from 'vitest';
import { MascotPhraseCreateSchema, MascotPhraseUpdateSchema } from '@freepotato/protocol';
import { LETTER_MS, PAUSE_MS, PHRASE_GAP_MS, letterTimes, phraseGap } from './mascotSpeech.ts';

describe('mascot speech', () => {
  it('waits one to five minutes between phrases', () => {
    expect(phraseGap(() => 0)).toBe(PHRASE_GAP_MS.min);
    expect(phraseGap(() => 0.999999)).toBeCloseTo(PHRASE_GAP_MS.max, -1);
    expect(PHRASE_GAP_MS).toEqual({ min: 60_000, max: 300_000 });
  });

  it('types a letter at a time, pausing after punctuation', () => {
    expect(letterTimes('Да')).toEqual([0, LETTER_MS]);
    const times = letterTimes('Ну, всё!');
    // The space after the comma comes after a breath.
    expect(times[3]! - times[2]!).toBe(LETTER_MS + PAUSE_MS.comma);
    expect(times[2]! - times[1]!).toBe(LETTER_MS);
    expect(times).toHaveLength(8);
    expect(letterTimes('Привет. Ура')[7]! - letterTimes('Привет. Ура')[6]!).toBe(
      LETTER_MS + PAUSE_MS.stop,
    );
  });

  it('counts emoji as one letter', () => {
    expect(letterTimes('🥔!')).toHaveLength(2);
  });

  it('accepts phrases up to 80 characters, trimmed', () => {
    expect(MascotPhraseCreateSchema.parse({ text: '  Привет  ' }).text).toBe('Привет');
    expect(MascotPhraseCreateSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(MascotPhraseCreateSchema.safeParse({ text: 'я'.repeat(81) }).success).toBe(false);
    expect(MascotPhraseUpdateSchema.safeParse({}).success).toBe(false);
    expect(MascotPhraseUpdateSchema.safeParse({ enabled: false }).success).toBe(true);
  });
});
