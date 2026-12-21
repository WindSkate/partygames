import { describe, expect, it } from 'vitest';
import {
  AUTHOR_POINTS,
  FINAL_MULTIPLIER,
  MAIN_STORY_BONUS,
  SOURCE_POINTS,
  scoreRound,
} from './scoring.ts';

const headlines = [
  { id: 'h1', authorId: 'a', sourceIds: ['b', 'b', 'c', null] },
  { id: 'h2', authorId: 'b', sourceIds: ['a', null] },
  { id: 'h3', authorId: 'c', sourceIds: ['a', 'b'] },
];

describe('scoreRound', () => {
  it('pays authors per vote, each source once per vote, and the main story a bonus', () => {
    const outcome = scoreRound({
      headlines,
      votes: new Map([
        ['b', 'h1'],
        ['c', 'h1'],
        ['a', 'h2'],
      ]),
      final: false,
    });
    expect(outcome.mainStories).toEqual(new Set(['h1']));
    expect(outcome.points.get('a')).toEqual({
      author: 2 * AUTHOR_POINTS + MAIN_STORY_BONUS,
      source: SOURCE_POINTS,
    });
    expect(outcome.points.get('b')).toEqual({ author: AUTHOR_POINTS, source: 2 * SOURCE_POINTS });
    expect(outcome.points.get('c')).toEqual({ author: 0, source: 2 * SOURCE_POINTS });
    expect(outcome.headlinePoints.get('h1')).toBe(2 * AUTHOR_POINTS + MAIN_STORY_BONUS);
  });

  it('shares the main story between ties and doubles the final round', () => {
    const outcome = scoreRound({
      headlines,
      votes: new Map([
        ['b', 'h1'],
        ['a', 'h2'],
      ]),
      final: true,
    });
    expect(outcome.mainStories).toEqual(new Set(['h1', 'h2']));
    expect(outcome.points.get('a')?.author).toBe(
      (AUTHOR_POINTS + MAIN_STORY_BONUS) * FINAL_MULTIPLIER,
    );
  });

  it('has no main story without votes, and ignores votes for unknown headlines', () => {
    const outcome = scoreRound({ headlines, votes: new Map([['a', 'nope']]), final: false });
    expect(outcome.mainStories.size).toBe(0);
    expect(outcome.points.get('a')).toEqual({ author: 0, source: 0 });
  });

  it('never pays authors as sources of their own headline', () => {
    const outcome = scoreRound({
      headlines: [{ id: 'h1', authorId: 'a', sourceIds: ['a', 'b'] }],
      votes: new Map([['b', 'h1']]),
      final: false,
    });
    expect(outcome.points.get('a')?.source).toBe(0);
    expect(outcome.points.get('b')?.source).toBe(SOURCE_POINTS);
  });
});
