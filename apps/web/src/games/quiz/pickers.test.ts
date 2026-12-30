import { describe, expect, it } from 'vitest';
import { namesThatFit } from './pickers.ts';

describe('names on an answer', () => {
  it('shows everyone while they fit', () => {
    expect(namesThatFit([], 520)).toBe(0);
    expect(namesThatFit(['Аня', 'Боря', 'Вера'], 520)).toBe(3);
  });

  it('leaves room for the counter when some do not', () => {
    const names = Array.from({ length: 12 }, () => 'Маша');
    const fit = namesThatFit(names, 520);
    expect(fit).toBeGreaterThan(1);
    expect(fit).toBeLessThan(12);
  });

  it('fits at least one name of the greatest length', () => {
    expect(namesThatFit(['Ж'.repeat(16), 'Ж'.repeat(16)], 520)).toBe(1);
  });
});
