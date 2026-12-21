/** Points per vote for the author of a headline. */
export const AUTHOR_POINTS = 100;
/** Points per vote for every other player whose words the headline used. */
export const SOURCE_POINTS = 30;
/** Bonus for the author of the round's main story (most votes; ties share it). */
export const MAIN_STORY_BONUS = 100;
/** The final round counts double. */
export const FINAL_MULTIPLIER = 2;

export interface ScoredHeadline {
  id: string;
  authorId: string;
  /** Writers of the hand words in it; null for glue, punctuation and reserve words. */
  sourceIds: (string | null)[];
}

export interface RoundScore {
  author: number;
  source: number;
}

export interface RoundOutcome {
  /** Points by player for this round. */
  points: Map<string, RoundScore>;
  /** Votes by headline id. */
  votes: Map<string, number>;
  /** Ids of the main stories: the most votes, at least one. */
  mainStories: Set<string>;
  /** Author points by headline id (votes, bonus, multiplier). */
  headlinePoints: Map<string, number>;
}

/**
 * Scores a round. Each vote gives the author AUTHOR_POINTS and each distinct
 * source (other than the author) SOURCE_POINTS, however many of their words
 * the headline uses. The main story adds MAIN_STORY_BONUS; the final round
 * doubles everything.
 */
export function scoreRound(params: {
  headlines: ScoredHeadline[];
  /** Headline id by voter id. */
  votes: Map<string, string>;
  final: boolean;
}): RoundOutcome {
  const multiplier = params.final ? FINAL_MULTIPLIER : 1;
  const votes = new Map<string, number>(params.headlines.map((headline) => [headline.id, 0]));
  for (const headlineId of params.votes.values()) {
    if (votes.has(headlineId)) votes.set(headlineId, (votes.get(headlineId) ?? 0) + 1);
  }
  const most = Math.max(0, ...votes.values());
  const mainStories = new Set(
    most > 0 ? [...votes].filter(([, count]) => count === most).map(([id]) => id) : [],
  );

  const points = new Map<string, RoundScore>();
  const add = (playerId: string, kind: keyof RoundScore, amount: number) => {
    const score = points.get(playerId) ?? { author: 0, source: 0 };
    score[kind] += amount * multiplier;
    points.set(playerId, score);
  };
  const headlinePoints = new Map<string, number>();
  for (const headline of params.headlines) {
    const count = votes.get(headline.id) ?? 0;
    const authorPoints =
      count * AUTHOR_POINTS + (mainStories.has(headline.id) ? MAIN_STORY_BONUS : 0);
    add(headline.authorId, 'author', authorPoints);
    headlinePoints.set(headline.id, authorPoints * multiplier);
    const sources = new Set(
      headline.sourceIds.filter(
        (sourceId): sourceId is string => sourceId !== null && sourceId !== headline.authorId,
      ),
    );
    for (const sourceId of sources) add(sourceId, 'source', count * SOURCE_POINTS);
  }
  return { points, votes, mainStories, headlinePoints };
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
