import { describe, expect, it } from 'vitest';
import { rank, scoreAnswer } from './scoring.ts';

describe('scoreAnswer', () => {
  const base = { durationMs: 30_000 };

  it('gives nothing for a wrong answer', () => {
    expect(scoreAnswer({ ...base, correct: false, speedBonus: true, elapsedMs: 0 })).toBe(0);
  });

  it('scales the bonus with the remaining time', () => {
    expect(scoreAnswer({ ...base, correct: true, speedBonus: true, elapsedMs: 0 })).toBe(1000);
    expect(scoreAnswer({ ...base, correct: true, speedBonus: true, elapsedMs: 15_000 })).toBe(750);
    expect(scoreAnswer({ ...base, correct: true, speedBonus: true, elapsedMs: 40_000 })).toBe(500);
  });

  it('gives the full 1000 without the speed bonus', () => {
    expect(scoreAnswer({ ...base, correct: true, speedBonus: false, elapsedMs: 29_000 })).toBe(
      1000,
    );
  });
});

describe('rank', () => {
  it('shares ranks between equal scores', () => {
    const ranked = rank([
      { name: 'Боря', score: 500 },
      { name: 'Аня', score: 900 },
      { name: 'Вера', score: 500 },
      { name: 'Гена', score: 0 },
    ]);
    expect(ranked.map((entry) => [entry.name, entry.rank])).toEqual([
      ['Аня', 1],
      ['Боря', 2],
      ['Вера', 2],
      ['Гена', 4],
    ]);
  });
});
