import {
  NEWS_GLUE_WORDS,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_HEADLINE_MAX_TILES,
  NEWS_HEADLINE_MIN_TILES,
  NEWS_PUNCTUATION,
  headlineText,
  isEndingEdit,
  type NewsTile,
  type NewsWord,
} from '@freepotato/protocol';

/** Words, numbers and hyphenated words such as «кое-что». */
const WORD = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;
const MAX_WORD_LENGTH = 20;
/** At most this many archive words (from the last main story) go into a hand. */
export const ARCHIVE_WORDS_PER_HAND = 2;

const glue = new Set<string>(NEWS_GLUE_WORDS);
const punctuation = new Set<string>(NEWS_PUNCTUATION);

/** A word in a hand. `sourceId` is the player who wrote it; null for reserve words. */
export interface HandWord {
  id: string;
  text: string;
  sourceId: string | null;
}

/** A word in the pool before dealing. */
export interface SourcedWord {
  text: string;
  sourceId: string | null;
}

/**
 * Cuts an interview answer into the words that may go into hands: lower case,
 * punctuation and emoji dropped, glue words dropped (everyone has them anyway),
 * no repeats.
 */
export function tokenize(text: string): string[] {
  const words = text.toLowerCase().match(WORD) ?? [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const word of words) {
    if (word.length > MAX_WORD_LENGTH || glue.has(word) || seen.has(word)) continue;
    seen.add(word);
    result.push(word);
  }
  return result;
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/**
 * Deals one hand per player.
 *
 * - Only other players' words, taken round-robin across their sources, so
 *   everyone's material reaches every hand; the least dealt words go first, so
 *   the pool spreads over the hands before words repeat.
 * - Up to ARCHIVE_WORDS_PER_HAND archive words, not written by the hand's owner.
 * - No word twice in a hand; reserve words fill what the pool cannot.
 */
export function dealHands(params: {
  playerIds: string[];
  /** Words of this round's interviews by their writer. */
  words: Map<string, string[]>;
  archive: SourcedWord[];
  reserve: string[];
  size: number;
  random: () => number;
}): Map<string, HandWord[]> {
  const { size, random } = params;
  const uses = new Map<string, number>();
  const useKey = (word: SourcedWord) => `${word.sourceId ?? ''}\u0000${word.text}`;
  const pools = new Map<string, SourcedWord[]>();
  for (const [sourceId, texts] of params.words) {
    pools.set(
      sourceId,
      shuffle(texts, random).map((text) => ({ text, sourceId })),
    );
  }

  const hands = new Map<string, HandWord[]>();
  for (const playerId of params.playerIds) {
    const picked: SourcedWord[] = [];
    const has = (text: string) => picked.some((word) => word.text === text);
    const take = (word: SourcedWord) => {
      picked.push(word);
      uses.set(useKey(word), (uses.get(useKey(word)) ?? 0) + 1);
    };

    const archive = shuffle(
      params.archive.filter((word) => word.sourceId !== playerId),
      random,
    );
    for (const word of archive) {
      if (picked.length >= Math.min(ARCHIVE_WORDS_PER_HAND, size)) break;
      if (!has(word.text)) take(word);
    }

    const sources = shuffle(
      [...pools.keys()].filter((sourceId) => sourceId !== playerId),
      random,
    );
    let progress = true;
    while (picked.length < size && progress) {
      progress = false;
      for (const sourceId of sources) {
        if (picked.length >= size) break;
        const candidates = (pools.get(sourceId) ?? []).filter((word) => !has(word.text));
        if (candidates.length === 0) continue;
        // Stable sort keeps the shuffled order among equally used words.
        candidates.sort((a, b) => (uses.get(useKey(a)) ?? 0) - (uses.get(useKey(b)) ?? 0));
        take(candidates[0] as SourcedWord);
        progress = true;
      }
    }

    for (const text of shuffle(params.reserve, random)) {
      if (picked.length >= size) break;
      if (!has(text)) take({ text, sourceId: null });
    }

    hands.set(
      playerId,
      shuffle(picked, random).map((word, index) => ({ id: `w${String(index)}`, ...word })),
    );
  }
  return hands;
}

/**
 * Turns tiles into printed words, checking them against the hand: every hand
 * word at most once and with at most its ending changed, glue and punctuation
 * from their lists. Returns null for tiles that are not even a draft (unknown
 * words, a hand word twice, a changed root).
 */
export function printTiles(tiles: NewsTile[], hand: HandWord[]): NewsWord[] | null {
  if (tiles.length > NEWS_HEADLINE_MAX_TILES) return null;
  const used = new Set<string>();
  const words: NewsWord[] = [];
  for (const tile of tiles) {
    switch (tile.kind) {
      case 'hand': {
        const word = hand.find((candidate) => candidate.id === tile.wordId);
        if (!word || used.has(word.id)) return null;
        if (
          tile.text !== undefined &&
          tile.text !== word.text &&
          !isEndingEdit(word.text, tile.text)
        )
          return null;
        used.add(word.id);
        words.push({ text: tile.text ?? word.text, punct: false, sourceId: word.sourceId });
        break;
      }
      case 'glue':
        if (!glue.has(tile.text)) return null;
        words.push({ text: tile.text, punct: false, sourceId: null });
        break;
      case 'punct':
        if (!punctuation.has(tile.text)) return null;
        words.push({ text: tile.text, punct: true, sourceId: null });
        break;
    }
  }
  return words;
}

/**
 * A draft may be printed: enough tiles, at least one hand word, not too long.
 * The lead-in does not count toward the length: it is not the player's to shorten.
 */
export function isPrintable(tiles: NewsTile[], words: NewsWord[]): boolean {
  return (
    tiles.length >= NEWS_HEADLINE_MIN_TILES &&
    tiles.some((tile) => tile.kind === 'hand') &&
    headlineText({ leadIn: null, words }).length <= NEWS_HEADLINE_MAX_LENGTH
  );
}

/** Replaces `{player}` in a question with a name. */
export function fillQuestion(text: string, name: string): string {
  return text.replaceAll('{player}', name);
}
