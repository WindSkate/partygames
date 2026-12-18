import { useEffect, useRef, useState } from 'react';

/** How often the mascot speaks up in the lobby: a random pause in this range. */
export const PHRASE_GAP_MS = { min: 60_000, max: 300_000 } as const;
/** One letter at about the pace it would be said aloud. */
export const LETTER_MS = 65;
/** Extra breath after a comma-like mark, and after the end of a sentence. */
export const PAUSE_MS = { comma: 220, stop: 420 } as const;
/** A finished phrase stays this long, then fades out. */
export const HOLD_MS = 3000;
export const FADE_MS = 500;

export function phraseGap(random = Math.random): number {
  return PHRASE_GAP_MS.min + random() * (PHRASE_GAP_MS.max - PHRASE_GAP_MS.min);
}

/** The breath taken after this character, if it ends a part of the phrase. */
export function pauseAfter(char: string): number {
  if (/[,;:—–]/.test(char)) return PAUSE_MS.comma;
  if (/[.!?…]/.test(char)) return PAUSE_MS.stop;
  return 0;
}

/**
 * When each letter of `text` shows, in ms from the start: the first at 0,
 * then one per `LETTER_MS`, plus a pause after punctuation.
 */
export function letterTimes(text: string): number[] {
  const letters = [...text];
  const times: number[] = [];
  let at = 0;
  letters.forEach((letter, index) => {
    times.push(at);
    if (index < letters.length - 1) at += LETTER_MS + pauseAfter(letter);
  });
  return times;
}

export interface Speech {
  /** The phrase being said, whole (to lay it out once); null between phrases. */
  text: string | null;
  /** How many letters of it are out. */
  shown: number;
  /** Letters are coming out now (not in a pause): the mouth moves. */
  speaking: boolean;
  /** Fading out. */
  leaving: boolean;
}

const SILENT: Speech = { text: null, shown: 0, speaking: false, leaving: false };

/**
 * Says a random one of `lines` every 1–5 minutes, letter by letter. With
 * reduced motion the phrase shows whole. No lines, no speech.
 */
export function useMascotSpeech(lines: readonly string[]): Speech {
  const [speech, setSpeech] = useState<Speech>(SILENT);
  const latest = useRef(lines);
  useEffect(() => {
    latest.current = lines;
  }, [lines]);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (ms: number, run: () => void) => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms);
      timers.add(timer);
    };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const say = () => {
      const pool = latest.current;
      if (pool.length === 0) {
        later(phraseGap(), say);
        return;
      }
      const text = pool[Math.floor(Math.random() * pool.length)]!;
      const letters = [...text];
      const times = reduced ? letters.map(() => 0) : letterTimes(text);
      const end = times.at(-1)! + LETTER_MS;
      setSpeech({ text, shown: reduced ? letters.length : 1, speaking: !reduced, leaving: false });
      if (!reduced) {
        times.forEach((at, index) => {
          if (index === 0) return;
          later(at, () => setSpeech({ text, shown: index + 1, speaking: true, leaving: false }));
        });
        // The pause after a punctuation mark closes the mouth until the next letter.
        times.forEach((at, index) => {
          const pause = pauseAfter(letters[index]!);
          if (pause > 0 && index < letters.length - 1) {
            later(at + LETTER_MS, () => setSpeech((current) => ({ ...current, speaking: false })));
          }
        });
      }
      later(end, () => setSpeech((current) => ({ ...current, speaking: false })));
      later(end + HOLD_MS, () => setSpeech((current) => ({ ...current, leaving: true })));
      later(end + HOLD_MS + FADE_MS, () => {
        setSpeech(SILENT);
        later(phraseGap(), say);
      });
    };

    later(phraseGap(), say);
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, []);

  return speech;
}
