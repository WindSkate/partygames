import { useEffect, useMemo, useRef, useState } from 'react';
import type { BeatState } from '../audio/beat.ts';
import { Mascot } from '../ui/Mascot.tsx';
import {
  BEATS_PER_BAR,
  Choreographer,
  MOVE_BEATS,
  PHRASE_BARS,
  type DanceMove,
  type DanceMoveKind,
} from '../ui/choreography.ts';
import type { DanceFrame, DanceSource } from '../ui/danceClock.ts';

/**
 * A metronome standing in for the music: a steady beat at an adjustable
 * tempo and loudness, the real choreographer on top, and moves that can be
 * started by hand (on the next bar).
 */
class Metronome {
  bpm = 128;
  /** Slow motion: beats pass this many times slower than the tempo says. */
  speed = 1;
  intensity = 1;
  playing = true;
  #origin = performance.now();
  #beatAtOrigin = 0;
  #choreographer = new Choreographer();
  #forced: DanceMove | null = null;
  #frameTime = -1;
  #frame: DanceFrame | null = null;

  beatAt(ms: number): number {
    return this.#beatAtOrigin + ((ms - this.#origin) / 1000) * ((this.bpm * this.speed) / 60);
  }

  /** The time of a beat, in `performance.now()` milliseconds. */
  timeOf(beat: number): number {
    return this.#origin + ((beat - this.#beatAtOrigin) * 60_000) / (this.bpm * this.speed);
  }

  setTempo(bpm: number, speed: number) {
    // Keep counting from the same beat, at the new rate.
    const now = performance.now();
    this.#beatAtOrigin = this.beatAt(now);
    this.#origin = now;
    this.bpm = bpm;
    this.speed = speed;
  }

  setLoudness(intensity: number) {
    this.intensity = intensity;
  }

  setPlaying(playing: boolean) {
    this.playing = playing;
  }

  force(kind: DanceMoveKind) {
    const start = Math.ceil(this.beatAt(performance.now()) / BEATS_PER_BAR) * BEATS_PER_BAR;
    this.#forced = { kind, start, beats: MOVE_BEATS[kind] };
  }

  readonly source: DanceSource = (frameTime) => {
    if (frameTime === this.#frameTime && this.#frame) return this.#frame;
    this.#frameTime = frameTime;
    const value = this.beatAt(frameTime);
    const beat: BeatState = {
      beat: value,
      phase: value - Math.floor(value),
      intensity: this.playing ? this.intensity : 0,
      active: this.playing,
      bpm: this.bpm,
      track: null,
    };
    let plan = this.#choreographer.update(beat);
    const forced = this.#forced;
    if (forced && value >= forced.start + forced.beats) this.#forced = null;
    else if (forced) plan = { ...plan, move: forced };
    this.#frame = { beat, plan, music: this.playing, ducked: false };
    return this.#frame;
  };

  get frame(): DanceFrame | null {
    return this.#frame;
  }
}

/** Clicks along with the metronome, an accent on each bar. */
function useClicks(metronome: Metronome, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const context = new AudioContext();
    let next = Math.ceil(metronome.beatAt(performance.now()));
    const timer = setInterval(() => {
      const now = performance.now();
      if (!metronome.playing) {
        next = Math.ceil(metronome.beatAt(now));
        return;
      }
      if (next < metronome.beatAt(now)) next = Math.ceil(metronome.beatAt(now));
      while (metronome.timeOf(next) < now + 120) {
        const at = context.currentTime + Math.max(0, (metronome.timeOf(next) - now) / 1000);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = next % BEATS_PER_BAR === 0 ? 1500 : 1000;
        gain.gain.setValueAtTime(0.25, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(at);
        oscillator.stop(at + 0.06);
        next++;
      }
    }, 25);
    return () => {
      clearInterval(timer);
      void context.close();
    };
  }, [metronome, enabled]);
}

const MOVES: { kind: DanceMoveKind; label: string }[] = [
  { kind: 'handsUp', label: 'Руки вверх' },
  { kind: 'spin', label: 'Разворот' },
  { kind: 'headspin', label: 'На голове' },
  { kind: 'backspin', label: 'На спине' },
  { kind: 'pump', label: 'Кулаки (gabber)' },
];

const button =
  'rounded-full border-2 border-chalk/40 px-4 py-2 font-semibold hover:bg-chalk/15 aria-pressed:bg-butter aria-pressed:text-ink';

/** Dev-only preview of the mascot's dance: `/dev/mascot`. */
export default function MascotLab() {
  const metronome = useMemo(() => new Metronome(), []);
  const [bpm, setBpm] = useState(metronome.bpm);
  const [speed, setSpeed] = useState(metronome.speed);
  const [intensity, setIntensity] = useState(metronome.intensity);
  const [playing, setPlaying] = useState(metronome.playing);
  const [clicks, setClicks] = useState(false);
  const [status, setStatus] = useState('');
  const statusTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useClicks(metronome, clicks);

  useEffect(() => {
    statusTimer.current = setInterval(() => {
      const frame = metronome.frame;
      if (!frame) return;
      const beat = Math.max(0, frame.beat.beat);
      const bar = Math.floor(beat / BEATS_PER_BAR);
      const move = frame.plan.move;
      setStatus(
        `фраза ${String(Math.floor(bar / PHRASE_BARS) + 1)}, такт ${String((bar % PHRASE_BARS) + 1)}/8, ` +
          `доля ${String((Math.floor(beat) % BEATS_PER_BAR) + 1)} · стиль: ${frame.plan.style}` +
          (move
            ? ` · движение: ${move.kind} (${(beat - move.start).toFixed(1)}/${String(move.beats)})`
            : ''),
      );
    }, 150);
    return () => clearInterval(statusTimer.current);
  }, [metronome]);

  return (
    <div className="flex min-h-full flex-col gap-6 p-8">
      <h1 className="font-display text-3xl font-extrabold text-butter">Танцы маскота</h1>

      <div className="flex flex-wrap items-center gap-6 text-lg">
        <label className="flex items-center gap-3">
          BPM
          <input
            type="range"
            min={60}
            max={220}
            value={bpm}
            onChange={(event) => {
              const value = Number(event.target.value);
              metronome.setTempo(value, speed);
              setBpm(value);
            }}
          />
          <span className="w-12 font-display tabular-nums">{bpm}</span>
        </label>
        <label className="flex items-center gap-3">
          Замедление
          <select
            className="rounded bg-ink px-2 py-1"
            value={speed}
            onChange={(event) => {
              const value = Number(event.target.value);
              metronome.setTempo(bpm, value);
              setSpeed(value);
            }}
          >
            <option value={1}>нет</option>
            <option value={0.5}>×2</option>
            <option value={0.25}>×4</option>
            <option value={0.1}>×10</option>
          </select>
        </label>
        <label className="flex items-center gap-3">
          Громкость музыки
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={intensity}
            onChange={(event) => {
              const value = Number(event.target.value);
              metronome.setLoudness(value);
              setIntensity(value);
            }}
          />
          <span className="w-12 tabular-nums">{intensity.toFixed(2)}</span>
        </label>
        <button
          type="button"
          className={button}
          aria-pressed={playing}
          onClick={() => {
            metronome.setPlaying(!playing);
            setPlaying(!playing);
          }}
        >
          {playing ? 'Музыка играет' : 'Тишина'}
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={clicks}
          onClick={() => setClicks(!clicks)}
        >
          Щелчки метронома
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-lg text-chalk/75">С ближайшего такта:</span>
        {MOVES.map(({ kind, label }) => (
          <button key={kind} type="button" className={button} onClick={() => metronome.force(kind)}>
            {label}
          </button>
        ))}
      </div>

      <p className="font-mono text-base text-chalk/80" data-testid="dance-status">
        {status}
      </p>

      <div className="relative mt-auto flex items-end justify-around gap-12 border-b-4 border-ink/40 pt-40 pb-4">
        <figure className="flex flex-col items-center gap-2">
          <Mascot source={metronome.source} className="w-[460px]" />
          <figcaption className="text-chalk/60">как на заставке, 460 px</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-2">
          <Mascot source={metronome.source} mood="sit" className="w-[180px]" />
          <figcaption className="text-chalk/60">лобби: сидит, 180 px</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-2">
          <Mascot source={metronome.source} moves="calm" className="w-[101px]" />
          <figcaption className="text-chalk/60">у вопроса: без брейка</figcaption>
        </figure>
      </div>
    </div>
  );
}
