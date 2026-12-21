import { NEWS_LIMITS, NEWS_WORD_PATTERN } from '@freepotato/protocol';

/** The words of the text box: split by spaces, commas and new lines, lower case, no repeats. */
export function parseWords(text: string): { words: string[]; invalid: string[] } {
  const words: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const word = raw.trim().toLowerCase();
    if (word === '') continue;
    if (word.length > NEWS_LIMITS.wordLength || !NEWS_WORD_PATTERN.test(word)) {
      if (!invalid.includes(raw)) invalid.push(raw);
    } else if (!words.includes(word)) {
      words.push(word);
    }
  }
  return { words, invalid };
}
