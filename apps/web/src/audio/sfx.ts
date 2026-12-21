import { screenAudio } from './engine.ts';

/** One synthesized tone: an oscillator with a fast attack and an exponential fade. */
export interface Tone {
  /** Seconds after the sound starts. */
  at: number;
  /** Hz; `to` glides the pitch there over the tone. */
  freq: number;
  to?: number;
  /** Seconds until the tone has faded out. */
  dur: number;
  wave: OscillatorType;
  /** Peak level, 0..1, before the effects volume. */
  gain: number;
}

/** Equal-tempered pitch: `note(0)` is A4 (440 Hz). */
const note = (semitones: number) => 440 * 2 ** (semitones / 12);
const C5 = note(3);
const E5 = note(7);
const G5 = note(10);
const A5 = note(12);
const C6 = note(15);
const E6 = note(19);
const G6 = note(22);

const chord = (at: number, freqs: number[], dur: number, gain: number): Tone[] =>
  freqs.map((freq) => ({ at, freq, dur, wave: 'triangle', gain }));

/**
 * The screen's interface sounds, short and soft so they sit under the music.
 * They are synthesized, so there are no files to load.
 */
export const SOUNDS = {
  /** A player joined: two bubbly notes up. */
  join: [
    { at: 0, freq: E5, to: E5 * 1.06, dur: 0.12, wave: 'sine', gain: 0.35 },
    { at: 0.09, freq: A5, to: A5 * 1.06, dur: 0.2, wave: 'sine', gain: 0.35 },
  ],
  /** A player left: the same two notes down, quieter. */
  leave: [
    { at: 0, freq: A5, to: A5 * 0.94, dur: 0.12, wave: 'sine', gain: 0.22 },
    { at: 0.09, freq: E5, to: E5 * 0.94, dur: 0.2, wave: 'sine', gain: 0.22 },
  ],
  /** The game starts: a quick arpeggio. */
  start: [C5, E5, G5, C6].map((freq, index): Tone => ({
    at: index * 0.08,
    freq,
    dur: 0.35,
    wave: 'triangle',
    gain: 0.22,
  })),
  /** A question appears: a light two-note chime. */
  question: [
    { at: 0, freq: G5, dur: 0.6, wave: 'sine', gain: 0.25 },
    { at: 0.1, freq: E6, dur: 0.8, wave: 'sine', gain: 0.18 },
  ],
  /** Someone answered: a tiny pop. */
  answer: [{ at: 0, freq: 900, to: 520, dur: 0.09, wave: 'sine', gain: 0.3 }],
  /** One of the last seconds: a woodblock tick. */
  tick: [{ at: 0, freq: 1250, to: 1100, dur: 0.06, wave: 'square', gain: 0.07 }],
  /** The answer is shown: a bright major chord. */
  reveal: [
    ...chord(0, [C5, E5, G5], 0.7, 0.16),
    { at: 0.06, freq: C6, dur: 0.7, wave: 'sine', gain: 0.2 },
  ],
  /** The printing press: four mechanical ka-chunks, a low thump and a latch click each. */
  press: [0, 0.34, 0.68, 1.02].flatMap((at): Tone[] => [
    { at, freq: 120, to: 55, dur: 0.14, wave: 'square', gain: 0.16 },
    { at: at + 0.15, freq: 2300, to: 1700, dur: 0.035, wave: 'square', gain: 0.05 },
  ]),
  /** The main story gets its stamp, a moment after the results come up: a dull thud. */
  stamp: [
    { at: 1, freq: 160, to: 70, dur: 0.18, wave: 'triangle', gain: 0.4 },
    { at: 1, freq: 700, to: 300, dur: 0.05, wave: 'square', gain: 0.06 },
  ],
  /** The standings come up: a soft rising slide. */
  standings: [{ at: 0, freq: 300, to: 700, dur: 0.3, wave: 'triangle', gain: 0.18 }],
  /** The results: a short fanfare. */
  fanfare: [
    { at: 0, freq: G5, dur: 0.14, wave: 'triangle', gain: 0.3 },
    { at: 0.14, freq: G5, dur: 0.14, wave: 'triangle', gain: 0.3 },
    { at: 0.28, freq: G5, dur: 0.14, wave: 'triangle', gain: 0.3 },
    ...chord(0.44, [C6, E6, G6], 1.2, 0.16),
    { at: 0.44, freq: C5, dur: 1.2, wave: 'triangle', gain: 0.2 },
  ],
} satisfies Record<string, Tone[]>;

export type SoundName = keyof typeof SOUNDS;

const ATTACK = 0.006;

/** Plays a sound on the screen's effects bus; does nothing while sound is blocked. */
export function playSound(name: SoundName): void {
  const output = screenAudio.effectsOutput();
  if (!output) return;
  const { context, destination } = output;
  const start = context.currentTime + 0.01;
  for (const tone of SOUNDS[name] as Tone[]) {
    const at = start + tone.at;
    const oscillator = context.createOscillator();
    oscillator.type = tone.wave;
    oscillator.frequency.setValueAtTime(tone.freq, at);
    if (tone.to) oscillator.frequency.exponentialRampToValueAtTime(tone.to, at + tone.dur);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(tone.gain, at + ATTACK);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + tone.dur);
    oscillator.connect(envelope).connect(destination);
    oscillator.start(at);
    oscillator.stop(at + tone.dur + 0.05);
  }
}
