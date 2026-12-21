import { describe, expect, it } from 'vitest';
import { endingStemLength, headlineText, isEndingEdit } from '@freepotato/protocol';
import {
  ARCHIVE_WORDS_PER_HAND,
  dealHands,
  fillQuestion,
  isPrintable,
  printTiles,
  tokenize,
  type HandWord,
} from './words.ts';

/** A seeded generator, so deals are repeatable. */
function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe('tokenize', () => {
  it('lower-cases, drops punctuation, emoji, glue words and repeats', () => {
    expect(tokenize('Сосед съел Холодильник, и стал счастливым! 🙂 Сосед')).toEqual([
      'сосед',
      'съел',
      'холодильник',
      'счастливым',
    ]);
  });

  it('keeps hyphenated words and numbers, drops overlong words', () => {
    expect(tokenize('Кое-что за 300 рублей нечеловекоподобныйпредмет')).toEqual([
      'кое-что',
      '300',
      'рублей',
    ]);
  });
});

describe('dealHands', () => {
  const words = new Map([
    ['a', ['кот', 'пельмень', 'тапок', 'шаурма', 'утро', 'кофе']],
    ['b', ['дракон', 'маршрутка', 'бабушка', 'кофе', 'диван', 'сон']],
    ['c', ['огурец', 'носок', 'пингвин', 'налоги', 'дождь', 'зонт']],
  ]);
  const reserve = ['запас1', 'запас2', 'запас3', 'запас4', 'запас5', 'запас6'];

  it('gives each player only other players’ words, from every other source', () => {
    const hands = dealHands({
      playerIds: ['a', 'b', 'c'],
      words,
      archive: [],
      reserve,
      size: 8,
      random: seeded(),
    });
    for (const [playerId, hand] of hands) {
      expect(hand).toHaveLength(8);
      expect(hand.every((word) => word.sourceId !== playerId)).toBe(true);
      const sources = new Set(hand.map((word) => word.sourceId));
      expect(sources.size).toBe(2);
      expect(new Set(hand.map((word) => word.text)).size).toBe(8);
      expect(new Set(hand.map((word) => word.id)).size).toBe(8);
    }
  });

  it('spreads the pool over the hands before repeating words', () => {
    const hands = dealHands({
      playerIds: ['a', 'b', 'c'],
      words,
      archive: [],
      reserve,
      size: 6,
      random: seeded(7),
    });
    // a and c both draw from b's six words, three each: none is dealt twice.
    const fromB = [...(hands.get('a') ?? []), ...(hands.get('c') ?? [])].filter(
      (word) => word.sourceId === 'b',
    );
    expect(new Set(fromB.map((word) => word.text)).size).toBe(fromB.length);
  });

  it('fills short hands with reserve words that have no source', () => {
    const hands = dealHands({
      playerIds: ['a', 'b'],
      words: new Map([['b', ['дракон']]]),
      archive: [],
      reserve,
      size: 4,
      random: seeded(),
    });
    const hand = hands.get('a') ?? [];
    expect(hand).toHaveLength(4);
    expect(hand.filter((word) => word.sourceId === 'b')).toHaveLength(1);
    expect(hand.filter((word) => word.sourceId === null)).toHaveLength(3);
  });

  it('adds archive words, never the owner’s own', () => {
    const hands = dealHands({
      playerIds: ['a', 'b'],
      words,
      archive: [
        { text: 'архив1', sourceId: 'a' },
        { text: 'архив2', sourceId: 'c' },
        { text: 'архив3', sourceId: 'c' },
        { text: 'архив4', sourceId: 'c' },
      ],
      reserve,
      size: 8,
      random: seeded(),
    });
    const archiveIn = (id: string) =>
      (hands.get(id) ?? []).filter((word) => word.text.startsWith('архив'));
    expect(archiveIn('a')).toHaveLength(ARCHIVE_WORDS_PER_HAND);
    expect(archiveIn('a').every((word) => word.sourceId === 'c')).toBe(true);
    expect(archiveIn('b')).toHaveLength(ARCHIVE_WORDS_PER_HAND);
  });
});

describe('printTiles and isPrintable', () => {
  const hand: HandWord[] = [
    { id: 'w0', text: 'сосед', sourceId: 'b' },
    { id: 'w1', text: 'съел', sourceId: 'c' },
    { id: 'w2', text: 'диван', sourceId: null },
  ];

  it('prints hand, glue and punctuation tiles with their sources', () => {
    const tiles = [
      { kind: 'hand', wordId: 'w0' },
      { kind: 'glue', text: 'вдруг' },
      { kind: 'hand', wordId: 'w1' },
      { kind: 'hand', wordId: 'w2' },
      { kind: 'punct', text: '!' },
    ] as const;
    const words = printTiles([...tiles], hand);
    expect(words?.map((word) => word.sourceId)).toEqual(['b', null, 'c', null, null]);
    expect(headlineText({ leadIn: 'Срочно:', words: words ?? [] })).toBe(
      'Срочно: сосед вдруг съел диван!',
    );
    expect(isPrintable([...tiles], words ?? [])).toBe(true);
  });

  it('rejects unknown words, a hand word twice and glue that is not glue', () => {
    expect(printTiles([{ kind: 'hand', wordId: 'w9' }], hand)).toBeNull();
    expect(
      printTiles(
        [
          { kind: 'hand', wordId: 'w0' },
          { kind: 'hand', wordId: 'w0' },
        ],
        hand,
      ),
    ).toBeNull();
    expect(printTiles([{ kind: 'glue', text: 'холодильник' }], hand)).toBeNull();
    expect(printTiles([{ kind: 'punct', text: ';' }], hand)).toBeNull();
  });

  it('prints a changed ending and rejects a changed root', () => {
    const words = printTiles(
      [
        { kind: 'hand', wordId: 'w0', text: 'соседи' },
        { kind: 'hand', wordId: 'w1', text: 'съел' },
      ],
      hand,
    );
    expect(words).toEqual([
      { text: 'соседи', punct: false, sourceId: 'b' },
      { text: 'съел', punct: false, sourceId: 'c' },
    ]);
    expect(printTiles([{ kind: 'hand', wordId: 'w2', text: 'дворец' }], hand)).toBeNull();
  });

  it('needs two tiles and a hand word to print', () => {
    const one = [{ kind: 'hand', wordId: 'w0' }] as const;
    expect(isPrintable([...one], printTiles([...one], hand) ?? [])).toBe(false);
    const glueOnly = [
      { kind: 'glue', text: 'и' },
      { kind: 'glue', text: 'а' },
    ] as const;
    expect(isPrintable([...glueOnly], printTiles([...glueOnly], hand) ?? [])).toBe(false);
  });
});

describe('isEndingEdit', () => {
  it('accepts the examples of the rules', () => {
    expect(isEndingEdit('холодильник', 'холодильником')).toBe(true);
    expect(isEndingEdit('бабушка', 'бабушкой')).toBe(true);
    expect(isEndingEdit('пельмень', 'пельменем')).toBe(true);
    expect(isEndingEdit('счастливый', 'счастливым')).toBe(true);
    expect(isEndingEdit('кот', 'коты')).toBe(true);
    expect(isEndingEdit('кот', 'котов')).toBe(true);
    expect(isEndingEdit('кое-что', 'кое-чего')).toBe(true);
  });

  it('keeps all but the last two letters, at least three', () => {
    expect(endingStemLength('холодильник')).toBe(9);
    expect(endingStemLength('луна')).toBe(3);
    expect(endingStemLength('кот')).toBe(3);
    expect(endingStemLength('ты')).toBe(2);
    expect(isEndingEdit('холодильник', 'холодильн')).toBe(true);
    expect(isEndingEdit('холодильник', 'холоди')).toBe(false);
    expect(isEndingEdit('кот', 'ко')).toBe(false);
    expect(isEndingEdit('луна', 'луну')).toBe(true);
    expect(isEndingEdit('луна', 'лупа')).toBe(false);
  });

  it('adds at most three letters, letters only, lower case', () => {
    expect(isEndingEdit('кот', 'котище')).toBe(true);
    expect(isEndingEdit('кот', 'котищем')).toBe(false);
    expect(isEndingEdit('бабушка', 'бабуш')).toBe(true);
    expect(isEndingEdit('бабушка', 'бабушкаааа')).toBe(true);
    expect(isEndingEdit('бабушка', 'бабушкааааа')).toBe(false);
    expect(isEndingEdit('кот', 'кот!')).toBe(false);
    expect(isEndingEdit('кот', 'кот ы')).toBe(false);
    expect(isEndingEdit('кот', 'Коты')).toBe(false);
    expect(isEndingEdit('кот', 'кот-')).toBe(false);
  });
});

describe('headlineText', () => {
  it('spaces the dash and sticks other punctuation to the word before', () => {
    const words = ['кот', '—', 'депутат', ',', 'но', 'грустный', '…'].map((text) => ({ text }));
    expect(headlineText({ leadIn: null, words })).toBe('кот — депутат, но грустный…');
  });
});

describe('fillQuestion', () => {
  it('puts a player’s name into the question', () => {
    expect(fillQuestion('Что {player} прячет в холодильнике?', 'Аня')).toBe(
      'Что Аня прячет в холодильнике?',
    );
  });
});
