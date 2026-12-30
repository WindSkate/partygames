import { describe, expect, it } from 'vitest';
import { PLAYER_COLOR_COUNT } from '@freepotato/protocol';
import { playerColor, playerColors } from './playerColors.ts';

describe('player colours', () => {
  it('has a colour of its own for every slot', () => {
    expect(playerColors).toHaveLength(PLAYER_COLOR_COUNT);
    const slots = Array.from({ length: PLAYER_COLOR_COUNT }, (_, index) => playerColor(index));
    expect(new Set(slots).size).toBe(PLAYER_COLOR_COUNT);
  });
});
