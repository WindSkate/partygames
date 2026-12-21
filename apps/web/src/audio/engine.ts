import { mediaUrl, type MusicTrack } from '@freepotato/protocol';
import { Playlist } from './playlist.ts';

/** Where the screen is: the lobby (and results) or a running game. */
export type MusicMode = 'lobby' | 'game';

export interface AudioSettings {
  muted: boolean;
  /** 0..1 */
  music: number;
  /** 0..1, question sounds and other effects. */
  effects: number;
}

export interface AudioSnapshot extends AudioSettings {
  /** The browser refused to start sound until the user interacts with the page. */
  blocked: boolean;
  /** The music track playing (or waiting to play while blocked). */
  track: MusicTrack | null;
  /** Music is faded out for a question's own sound. */
  ducked: boolean;
}

const SETTINGS_KEY = 'freepotato.audio';
const DEFAULT_SETTINGS: AudioSettings = { muted: false, music: 0.6, effects: 0.9 };

/** Loudness of what plays, before the user's volume and mute; 0..1. */
export interface AudioLevels {
  /** Kick drum range, roughly 40–180 Hz. */
  bass: number;
  /** The whole spectrum up to ~5 kHz. */
  energy: number;
}

/** Position in the current music track, for moving in time with it. */
export interface MusicClock {
  trackId: string;
  /** Seconds into the track. */
  time: number;
  /** Track length in seconds; null until the file's metadata is known. */
  duration: number | null;
  bpm: number | null;
}

/** Seconds. */
const CROSSFADE = 2.5;
const DUCK_DOWN = 0.8;
/** The music's level under speech: about −12 dB, a background that does not cover the voice. */
export const SPEECH_DUCK_LEVEL = 0.25;
const DUCK_UP = 1.8;
/** After this many failed tracks in a row the music stops until the list changes. */
const MAX_FAILURES = 3;

interface Deck {
  track: MusicTrack;
  element: HTMLAudioElement;
  gain: GainNode;
  /** Set once the next track was started from this one. */
  handedOver: boolean;
}

function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    const level = (value: unknown, fallback: number) =>
      typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;
    return {
      muted: parsed.muted === true,
      music: level(parsed.music, DEFAULT_SETTINGS.music),
      effects: level(parsed.effects, DEFAULT_SETTINGS.effects),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Perceived loudness grows roughly with the square of the gain. */
const curve = (level: number) => level * level;

/**
 * Sound of the shared screen: background music with crossfades, question
 * sounds on an effects bus, and ducking of the music while an effect that asks
 * for it plays. One instance per page (see `screenAudio`).
 *
 *   music decks → duck → music bus ────────────┐
 *   question sounds → effects in → effects bus ─┴→ master → speakers
 *   duck + effects in → analyser (levels for the mascot, before volume and mute)
 */
export class ScreenAudio {
  #context: AudioContext | null = null;
  #master: GainNode | null = null;
  #musicBus: GainNode | null = null;
  #duck: GainNode | null = null;
  #effectsBus: GainNode | null = null;
  #effectsIn: GainNode | null = null;
  #analyser: AnalyserNode | null = null;
  #spectrum: Uint8Array<ArrayBuffer> | null = null;

  #settings = loadSettings();
  #blocked = false;
  /** Levels the music is held down to, one per holder; the lowest wins. */
  readonly #duckHolds = new Map<symbol, number>();
  #mode: MusicMode | null = null;
  #playlists = { lobby: new Playlist('random'), game: new Playlist('shuffle') };
  #deck: Deck | null = null;
  #failures = 0;
  #connected = new WeakSet<HTMLMediaElement>();
  #listeners = new Set<() => void>();
  #snapshot: AudioSnapshot;
  #gestureListening = false;

  constructor() {
    this.#snapshot = this.#makeSnapshot();
  }

  // --- React binding (useSyncExternalStore)

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): AudioSnapshot => this.#snapshot;

  // --- Settings

  setMuted(muted: boolean): void {
    this.#updateSettings({ muted });
  }

  setMusicVolume(level: number): void {
    this.#updateSettings({ music: Math.min(1, Math.max(0, level)) });
  }

  setEffectsVolume(level: number): void {
    this.#updateSettings({ effects: Math.min(1, Math.max(0, level)) });
  }

  // --- Music

  /**
   * Plays `tracks` for `mode`; null mode stops the music. Calling it again with
   * the same mode only updates the list: the current track keeps playing if it
   * is still there.
   */
  setMusic(mode: MusicMode | null, tracks: MusicTrack[]): void {
    if (mode === null) {
      this.#mode = null;
      this.#fadeOut(this.#deck, 1);
      this.#deck = null;
      this.#emit();
      return;
    }
    const playlist = this.#playlists[mode];
    const sameList =
      playlist.tracks.map((track) => track.id).join() === tracks.map((track) => track.id).join();
    if (!sameList) {
      playlist.setTracks(tracks);
      this.#failures = 0;
    }
    if (
      mode === this.#mode &&
      (this.#deck === null ? tracks.length === 0 : playlist.has(this.#deck.track))
    ) {
      return;
    }
    this.#mode = mode;
    this.#advance();
  }

  // --- Effects

  /** Routes a media element (e.g. a question sound) through the effects bus. */
  connectEffect(element: HTMLMediaElement): void {
    const graph = this.#ensureGraph();
    if (!graph || this.#connected.has(element)) return;
    this.#connected.add(element);
    graph.context.createMediaElementSource(element).connect(graph.effectsIn);
  }

  /**
   * Where to play a synthesized effect: the audio context and the effects
   * input. Null while sound is blocked by the browser, so effects are skipped
   * rather than queued up to burst out later.
   */
  effectsOutput(): { context: AudioContext; destination: AudioNode } | null {
    const graph = this.#ensureGraph();
    if (!graph || graph.context.state !== 'running') return null;
    return { context: graph.context, destination: graph.effectsIn };
  }

  /**
   * Fades the music down until the returned release function is called: out
   * completely by default (a sound that must be heard alone), or to `level`
   * (0–1) to keep it under speech. With several holds the lowest level wins.
   */
  holdDuck(level = 0): () => void {
    const hold = Symbol('duck');
    const before = this.#duckLevel();
    this.#duckHolds.set(hold, Math.min(1, Math.max(0, level)));
    if (this.#duckLevel() < before) this.#rampDuck(this.#duckLevel(), DUCK_DOWN);
    return () => {
      if (!this.#duckHolds.delete(hold)) return;
      const after = this.#duckLevel();
      if (after > level || this.#duckHolds.size === 0) this.#rampDuck(after, DUCK_UP);
    };
  }

  /** The music's level under the current holds: 1 without any. */
  #duckLevel(): number {
    return Math.min(1, ...this.#duckHolds.values());
  }

  /** Retries starting sound; call from a user gesture when `blocked`. */
  unlock(): void {
    const graph = this.#ensureGraph();
    if (!graph) return;
    void graph.context.resume().then(() => {
      if (this.#deck) void this.#play(this.#deck);
      else this.#setBlocked(graph.context.state !== 'running');
    });
  }

  // --- For visuals

  /** Current loudness; null before any sound was set up. Cheap enough to call every frame. */
  readLevels(): AudioLevels | null {
    const analyser = this.#analyser;
    const spectrum = this.#spectrum;
    if (!analyser || !spectrum || this.#context?.state !== 'running') return null;
    analyser.getByteFrequencyData(spectrum);
    const binHz = this.#context.sampleRate / analyser.fftSize;
    const average = (fromHz: number, toHz: number) => {
      const from = Math.max(1, Math.floor(fromHz / binHz));
      const to = Math.max(from, Math.min(spectrum.length - 1, Math.ceil(toHz / binHz)));
      let sum = 0;
      for (let bin = from; bin <= to; bin++) sum += spectrum[bin]!;
      return sum / (to - from + 1) / 255;
    };
    return { bass: average(40, 180), energy: average(40, 5000) };
  }

  /** The music track playing now; null when none is (or it is paused by the browser). */
  musicClock(): MusicClock | null {
    const deck = this.#deck;
    if (!deck || deck.element.paused) return null;
    const { currentTime, duration } = deck.element;
    return {
      trackId: deck.track.id,
      time: currentTime,
      duration: Number.isFinite(duration) && duration > 0 ? duration : null,
      bpm: deck.track.bpm,
    };
  }

  // --- Internals

  #ensureGraph() {
    if (!this.#context) {
      if (typeof AudioContext === 'undefined') return null;
      const context = new AudioContext();
      const master = context.createGain();
      const musicBus = context.createGain();
      const duck = context.createGain();
      const effectsBus = context.createGain();
      const effectsIn = context.createGain();
      duck.connect(musicBus).connect(master);
      effectsIn.connect(effectsBus).connect(master);
      master.connect(context.destination);
      // The analyser hears the mix before volume and mute, so the mascot keeps
      // the beat on a TV turned down (the screen's own mute stops it, see
      // ui/danceClock.ts). A silent path to the speakers keeps it running.
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.5;
      duck.connect(analyser);
      effectsIn.connect(analyser);
      const silent = context.createGain();
      silent.gain.value = 0;
      analyser.connect(silent).connect(context.destination);
      this.#analyser = analyser;
      this.#spectrum = new Uint8Array(analyser.frequencyBinCount);
      this.#effectsIn = effectsIn;
      this.#context = context;
      this.#master = master;
      this.#musicBus = musicBus;
      this.#duck = duck;
      this.#effectsBus = effectsBus;
      duck.gain.value = this.#duckLevel();
      this.#applySettings();
      context.addEventListener('statechange', () => {
        if (context.state === 'running' && this.#blocked) this.unlock();
      });
      this.#listenForGestures();
    }
    return {
      context: this.#context,
      duck: this.#duck!,
      effectsIn: this.#effectsIn!,
    };
  }

  /** A click or a remote key press anywhere lets the browser start sound. */
  #listenForGestures(): void {
    if (this.#gestureListening || typeof window === 'undefined') return;
    this.#gestureListening = true;
    const onGesture = () => {
      if (this.#blocked) this.unlock();
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
  }

  /** Crossfades from the current deck to the playlist's next track. */
  #advance(): void {
    const previous = this.#deck;
    this.#deck = null;
    this.#fadeOut(previous, CROSSFADE);
    const graph = this.#ensureGraph();
    const track =
      this.#mode && this.#failures < MAX_FAILURES ? this.#playlists[this.#mode].next() : null;
    if (graph && track) {
      const element = new Audio(mediaUrl(track.key));
      element.preload = 'auto';
      const gain = graph.context.createGain();
      gain.gain.value = 0;
      graph.context.createMediaElementSource(element).connect(gain).connect(graph.duck);
      const deck: Deck = { track, element, gain, handedOver: false };
      element.addEventListener('timeupdate', () => this.#onTime(deck));
      element.addEventListener('ended', () => this.#handOver(deck));
      element.addEventListener('error', () => {
        if (this.#deck !== deck) return;
        this.#failures++;
        this.#handOver(deck);
      });
      element.addEventListener('playing', () => {
        if (this.#deck === deck) this.#failures = 0;
      });
      this.#deck = deck;
      void this.#play(deck);
    }
    this.#emit();
  }

  #onTime(deck: Deck): void {
    const { duration, currentTime } = deck.element;
    if (
      Number.isFinite(duration) &&
      duration > CROSSFADE * 3 &&
      duration - currentTime < CROSSFADE
    ) {
      this.#handOver(deck);
    }
  }

  /** Starts the next track once per deck, when it ends or is about to. */
  #handOver(deck: Deck): void {
    if (deck.handedOver || this.#deck !== deck) return;
    deck.handedOver = true;
    this.#advance();
  }

  async #play(deck: Deck): Promise<void> {
    const context = this.#context;
    if (!context) return;
    // Without a user gesture resume() may stay pending forever, so it is not awaited:
    // the state is checked once the element has started.
    if (context.state !== 'running') void context.resume().catch(() => {});
    try {
      await deck.element.play();
    } catch (error) {
      if (this.#deck !== deck) return;
      // NotAllowedError: autoplay refused. Other errors arrive as the `error` event.
      if (error instanceof DOMException && error.name === 'NotAllowedError') this.#setBlocked(true);
      return;
    }
    if (this.#deck !== deck) return;
    const now = context.currentTime;
    deck.gain.gain.cancelScheduledValues(now);
    deck.gain.gain.setValueAtTime(deck.gain.gain.value, now);
    deck.gain.gain.linearRampToValueAtTime(1, now + CROSSFADE);
    this.#setBlocked(context.state !== 'running');
  }

  #fadeOut(deck: Deck | null, seconds: number): void {
    if (!deck || !this.#context) return;
    deck.handedOver = true;
    const now = this.#context.currentTime;
    const gain = deck.gain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + seconds);
    setTimeout(
      () => {
        deck.element.pause();
        deck.element.removeAttribute('src');
        deck.element.load();
        deck.gain.disconnect();
      },
      seconds * 1000 + 100,
    );
  }

  #rampDuck(target: number, seconds: number): void {
    if (this.#context && this.#duck) {
      const now = this.#context.currentTime;
      const gain = this.#duck.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(target, now + seconds);
    }
    this.#emit();
  }

  #updateSettings(change: Partial<AudioSettings>): void {
    this.#settings = { ...this.#settings, ...change };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.#settings));
    } catch {
      // Private mode or full storage: the setting lasts until reload.
    }
    this.#applySettings();
    this.#emit();
  }

  #applySettings(): void {
    if (!this.#context) return;
    const now = this.#context.currentTime;
    const set = (node: GainNode | null, value: number) =>
      node?.gain.setTargetAtTime(value, now, 0.05);
    set(this.#master, this.#settings.muted ? 0 : 1);
    set(this.#musicBus, curve(this.#settings.music));
    set(this.#effectsBus, curve(this.#settings.effects));
  }

  #setBlocked(blocked: boolean): void {
    if (blocked === this.#blocked) return;
    this.#blocked = blocked;
    this.#emit();
  }

  #makeSnapshot(): AudioSnapshot {
    return {
      ...this.#settings,
      blocked: this.#blocked,
      track: this.#deck?.track ?? null,
      ducked: this.#duckHolds.size > 0,
    };
  }

  #emit(): void {
    this.#snapshot = this.#makeSnapshot();
    for (const listener of this.#listeners) listener();
  }
}

/** The page's audio; created lazily so nothing touches Web Audio before it is needed. */
export const screenAudio = new ScreenAudio();
