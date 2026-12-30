import { describe, expect, it } from 'vitest';
import { advance, moveTo, optionAt, startAt } from './carousel.ts';

/** The option in the middle of the view. */
const middle = (position: number, count: number) => optionAt(position + 1, count);

describe('category carousel', () => {
  it('starts with the chosen card in the middle', () => {
    expect(middle(startAt(0, 15).position, 15)).toBe(0);
    expect(middle(startAt(14, 15).position, 15)).toBe(14);
  });

  it('stands at the first card when all of them fit', () => {
    expect(startAt(2, 3).position).toBe(0);
    expect(moveTo(startAt(2, 3), 1, 3).position).toBe(0);
    expect(startAt(0, 1).position).toBe(0);
  });

  it('goes round and round one card at a time', () => {
    let state = startAt(0, 4);
    const seen: number[] = [];
    for (let step = 0; step < 6; step++) {
      state = advance(state);
      seen.push(middle(state.position, 4));
      expect(state.to - state.from).toBe(1);
    }
    expect(seen).toEqual([1, 2, 3, 0, 1, 2]);
  });

  it('takes the shorter way to a new choice, across the seam too', () => {
    const start = startAt(1, 15);
    const back = moveTo(start, 14, 15);
    expect(back.position - start.position).toBe(-2);
    expect(middle(back.position, 15)).toBe(14);
    const on = moveTo(start, 6, 15);
    expect(on.position - start.position).toBe(5);
  });

  it('keeps every passed card drawn while choices change quickly', () => {
    const start = startAt(5, 15);
    const state = moveTo(moveTo(start, 10, 15), 3, 15);
    expect(middle(state.position, 15)).toBe(3);
    expect(state.from).toBeLessThanOrEqual(start.position - 2);
    expect(state.to).toBeGreaterThanOrEqual(start.position + 5);
  });
});
