/** Points for a correct answer without a speed bonus, and the bonus ceiling. */
export const BASE_POINTS = 500;
export const MAX_SPEED_BONUS = 500;

/**
 * Correct answers earn BASE_POINTS plus a bonus that shrinks linearly to zero
 * over the question's duration; with the bonus off they earn the full 1000.
 */
export function scoreAnswer(params: {
  correct: boolean;
  speedBonus: boolean;
  elapsedMs: number;
  durationMs: number;
}): number {
  if (!params.correct) return 0;
  if (!params.speedBonus) return BASE_POINTS + MAX_SPEED_BONUS;
  const remaining = Math.min(1, Math.max(0, 1 - params.elapsedMs / params.durationMs));
  return BASE_POINTS + Math.round(MAX_SPEED_BONUS * remaining);
}

/** Sorts by score (then name) and assigns competition ranks: 1, 1, 3. */
export function rank<T extends { score: number; name: string }>(
  entries: T[],
): (T & { rank: number })[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return sorted.map((entry, index) => {
    const firstWithScore = sorted.findIndex((other) => other.score === entry.score);
    return { ...entry, rank: (firstWithScore === -1 ? index : firstWithScore) + 1 };
  });
}
