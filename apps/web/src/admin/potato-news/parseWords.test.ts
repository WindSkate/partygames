import { describe, expect, it } from 'vitest';
import { parseWords } from './parseWords.ts';

describe('parseWords', () => {
  it('splits by spaces, commas and lines, in lower case, without repeats', () => {
    expect(parseWords('Пельмень, депутат\nкое-что  пельмень;КОТ')).toEqual({
      words: ['пельмень', 'депутат', 'кое-что', 'кот'],
      invalid: [],
    });
  });

  it('reports what cannot be a word', () => {
    expect(parseWords('кот два! -нет ааааааааааааааааааааа')).toEqual({
      words: ['кот'],
      invalid: ['два!', '-нет', 'ааааааааааааааааааааа'],
    });
  });
});
