import { describe, expect, it } from 'vitest';
import { finaleSteps, winnerAt } from './finale.ts';

const ranksOf = (ranks: number[]) => finaleSteps(ranks).map((step) => step.rank);

describe('quiz finale', () => {
  it('goes from the bottom of the table to the winner', () => {
    expect(ranksOf([1, 2, 3, 4, 5])).toEqual([4, 3, 2, 1]);
    expect(ranksOf([1, 2])).toEqual([2, 1]);
    expect(ranksOf([1])).toEqual([1]);
    expect(ranksOf([])).toEqual([]);
  });

  it('brings up players who tie together', () => {
    expect(ranksOf([1, 1, 3])).toEqual([3, 1]);
    expect(ranksOf([1, 2, 2, 4])).toEqual([3, 2, 1]);
    expect(ranksOf([1, 1, 1, 1])).toEqual([1]);
  });

  it('shows the winner last, at the moment the phones wait for', () => {
    for (const ranks of [[1], [1, 2], [1, 1], [1, 1, 3], [1, 2, 2, 4], [1, 2, 3, 4, 5, 6]]) {
      const steps = finaleSteps(ranks);
      const times = steps.map((step) => step.atMs);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(steps.at(-1)).toEqual({ rank: 1, atMs: winnerAt(ranks.length) });
    }
  });
});
