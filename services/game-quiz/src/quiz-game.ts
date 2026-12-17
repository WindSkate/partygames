import {
  QUIZ_OPTION_COUNT,
  mediaUrl,
  type GameEvent,
  type PlayerPublic,
  type QuizInput,
  type QuizPlayerView,
  type QuizResults,
  type QuizScreenView,
  type QuizStanding,
} from '@freepotato/protocol';
import { rank, scoreAnswer } from './scoring.ts';

export interface QuizQuestion {
  text: string;
  options: string[];
  correctIndex: number;
  /** Media keys (see `mediaUrl`). */
  image: string | null;
  audio: string | null;
}

export interface QuizConfig {
  durationMs: number;
  speedBonus: boolean;
}

/** Pauses between phases. */
export const PHASE_MS = { intro: 3000, reveal: 5000, leaderboard: 5000 } as const;

type Phase = 'intro' | 'question' | 'reveal' | 'leaderboard' | 'final';

interface Score {
  score: number;
  correct: number;
  delta: number;
}

/**
 * One running quiz in one room. The server owns every timer; each phase change
 * publishes full views for the screen and for every player.
 */
export class QuizGame {
  readonly #roomCode: string;
  readonly #questions: QuizQuestion[];
  readonly #config: QuizConfig;
  readonly #emit: (events: GameEvent[]) => void;
  #players: PlayerPublic[];
  /** Players who left the room mid-game; they stay in the standings. */
  readonly #departed = new Map<string, PlayerPublic>();
  #phase: Phase = 'intro';
  #index = 0;
  #deadline = 0;
  #questionStartedAt = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #scores = new Map<string, Score>();
  /** Answers to the current question (confirmed, or picks committed at the reveal). */
  readonly #answers = new Map<string, number>();
  /** Selected but unconfirmed options; they become answers when time runs out. */
  readonly #picks = new Map<string, number>();
  /** Players present when the current question started; only they may answer it. */
  readonly #eligible = new Set<string>();

  constructor(params: {
    roomCode: string;
    players: PlayerPublic[];
    questions: QuizQuestion[];
    config: QuizConfig;
    emit: (events: GameEvent[]) => void;
  }) {
    if (params.questions.length === 0) throw new Error('A quiz needs at least one question');
    this.#roomCode = params.roomCode;
    this.#players = params.players;
    this.#questions = params.questions;
    this.#config = params.config;
    this.#emit = params.emit;
  }

  start(): void {
    this.#phase = 'intro';
    this.#deadline = Date.now() + PHASE_MS.intro;
    this.#publish();
    this.#schedule(PHASE_MS.intro, () => this.#startQuestion(0));
  }

  stop(): void {
    clearTimeout(this.#timer);
  }

  setPlayers(players: PlayerPublic[]): void {
    const present = new Set(players.map((player) => player.id));
    const known = new Set(this.#everyone().map((player) => player.id));
    const startScore = this.#lateJoinScore();
    for (const player of this.#players) {
      if (!present.has(player.id)) this.#departed.set(player.id, { ...player, connected: false });
    }
    for (const id of present) this.#departed.delete(id);
    // Late joiners start level with the last player still in the game, not hopelessly behind.
    for (const player of players) {
      if (!known.has(player.id)) {
        this.#scores.set(player.id, { score: startScore, correct: 0, delta: 0 });
      }
    }
    this.#players = players;
    this.#publish();
    if (this.#phase === 'question' && this.#everyoneAnswered()) this.#reveal();
  }

  input(playerId: string, input: QuizInput): void {
    if (
      this.#phase !== 'question' ||
      input.questionIndex !== this.#index ||
      input.optionIndex >= QUIZ_OPTION_COUNT ||
      !this.#eligible.has(playerId) ||
      this.#answers.has(playerId)
    ) {
      return;
    }
    if (input.type === 'pick') {
      this.#picks.set(playerId, input.optionIndex);
      this.#emit([this.#playerEvent(playerId)]);
      return;
    }
    this.#picks.delete(playerId);
    this.#commit(playerId, input.optionIndex, Date.now() - this.#questionStartedAt);

    if (this.#everyoneAnswered()) {
      this.#reveal();
      return;
    }
    this.#emit([this.#screenEvent(), this.#playerEvent(playerId)]);
  }

  #commit(playerId: string, optionIndex: number, elapsedMs: number): void {
    this.#answers.set(playerId, optionIndex);
    const gained = scoreAnswer({
      correct: optionIndex === this.#question().correctIndex,
      speedBonus: this.#config.speedBonus,
      elapsedMs,
      durationMs: this.#config.durationMs,
    });
    const score = this.#score(playerId);
    this.#scores.set(playerId, {
      score: score.score + gained,
      correct: score.correct + (gained > 0 ? 1 : 0),
      delta: gained,
    });
  }

  #startQuestion(index: number): void {
    this.#phase = 'question';
    this.#index = index;
    this.#answers.clear();
    this.#picks.clear();
    this.#eligible.clear();
    for (const player of this.#players) {
      this.#eligible.add(player.id);
      this.#scores.set(player.id, { ...this.#score(player.id), delta: 0 });
    }
    this.#questionStartedAt = Date.now();
    this.#deadline = this.#questionStartedAt + this.#config.durationMs;
    this.#publish();
    this.#schedule(this.#config.durationMs, () => this.#reveal());
  }

  #reveal(): void {
    // Unconfirmed picks count as answers given at the very end: no speed bonus.
    for (const [playerId, optionIndex] of this.#picks) {
      if (!this.#answers.has(playerId)) {
        this.#commit(playerId, optionIndex, this.#config.durationMs);
      }
    }
    this.#picks.clear();
    this.#phase = 'reveal';
    this.#publish();
    const last = this.#index === this.#questions.length - 1;
    this.#schedule(PHASE_MS.reveal, () => (last ? this.#finish() : this.#leaderboard()));
  }

  #leaderboard(): void {
    this.#phase = 'leaderboard';
    this.#deadline = Date.now() + PHASE_MS.leaderboard;
    this.#publish();
    this.#schedule(PHASE_MS.leaderboard, () => this.#startQuestion(this.#index + 1));
  }

  #finish(): void {
    this.#phase = 'final';
    clearTimeout(this.#timer);
    const results: QuizResults = { standings: this.#standings() };
    this.#emit([...this.#events(), { type: 'finished', roomCode: this.#roomCode, results }]);
  }

  /** Only connected players who may answer are waited for. */
  #everyoneAnswered(): boolean {
    const waitingFor = this.#players.filter(
      (player) => player.connected && this.#eligible.has(player.id),
    );
    return waitingFor.length > 0 && waitingFor.every((player) => this.#answers.has(player.id));
  }

  #schedule(ms: number, next: () => void): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(next, ms);
  }

  #publish(): void {
    this.#emit(this.#events());
  }

  #events(): GameEvent[] {
    return [this.#screenEvent(), ...this.#players.map((player) => this.#playerEvent(player.id))];
  }

  #question(): QuizQuestion {
    const question = this.#questions[this.#index];
    if (!question) throw new Error(`No question at index ${this.#index}`);
    return question;
  }

  #score(playerId: string): Score {
    return this.#scores.get(playerId) ?? { score: 0, correct: 0, delta: 0 };
  }

  /** The lowest score among players currently in the game; 0 when nobody is. */
  #lateJoinScore(): number {
    const scores = this.#players.map((player) => this.#score(player.id).score);
    return scores.length > 0 ? Math.min(...scores) : 0;
  }

  /** Everyone who took part in the game, including those who left. */
  #everyone(): PlayerPublic[] {
    return [...this.#players, ...this.#departed.values()];
  }

  #standings(): QuizStanding[] {
    return rank(
      this.#everyone().map((player) => ({
        playerId: player.id,
        name: player.name,
        colorIndex: player.colorIndex,
        ...this.#score(player.id),
        left: this.#departed.has(player.id),
      })),
    );
  }

  #questionFields() {
    const question = this.#question();
    return {
      index: this.#index,
      total: this.#questions.length,
      text: question.text,
      options: question.options,
      image: question.image ? mediaUrl(question.image) : null,
      audio: question.audio ? mediaUrl(question.audio) : null,
    };
  }

  #screenEvent(): GameEvent {
    return { type: 'screen-view', roomCode: this.#roomCode, view: this.#screenView() };
  }

  #playerEvent(playerId: string): GameEvent {
    return {
      type: 'player-view',
      roomCode: this.#roomCode,
      playerId,
      view: this.#playerView(playerId),
    };
  }

  #screenView(): QuizScreenView {
    switch (this.#phase) {
      case 'intro':
        return { phase: 'intro', total: this.#questions.length, deadline: this.#deadline };
      case 'question':
        return {
          phase: 'question',
          ...this.#questionFields(),
          deadline: this.#deadline,
          durationMs: this.#config.durationMs,
          players: this.#players.filter((player) => this.#eligible.has(player.id)),
          answered: [...this.#answers.keys()],
        };
      case 'reveal': {
        const picks: string[][] = Array.from({ length: QUIZ_OPTION_COUNT }, () => []);
        for (const [playerId, option] of this.#answers) picks[option]?.push(playerId);
        return {
          phase: 'reveal',
          ...this.#questionFields(),
          correctIndex: this.#question().correctIndex,
          // Includes players who left after answering, so their picks keep a name.
          players: this.#everyone(),
          picks,
        };
      }
      case 'leaderboard':
        return {
          phase: 'leaderboard',
          index: this.#index,
          total: this.#questions.length,
          standings: this.#standings(),
          deadline: this.#deadline,
        };
      case 'final':
        return { phase: 'final', standings: this.#standings() };
    }
  }

  #playerView(playerId: string): QuizPlayerView {
    const standings = this.#standings();
    const standing = standings.find((entry) => entry.playerId === playerId);
    const score = this.#score(playerId);
    const playerCount = standings.length;
    switch (this.#phase) {
      case 'intro':
        return { phase: 'intro', total: this.#questions.length, deadline: this.#deadline };
      case 'question':
        return {
          phase: 'question',
          ...this.#questionFields(),
          deadline: this.#deadline,
          durationMs: this.#config.durationMs,
          answeredIndex: this.#answers.get(playerId) ?? null,
          pickedIndex: this.#picks.get(playerId) ?? null,
          canAnswer: this.#eligible.has(playerId),
          score: score.score,
        };
      // The leaderboard is shown only on the screen; phones keep the answer result.
      case 'reveal':
      case 'leaderboard':
        return {
          phase: 'reveal',
          ...this.#questionFields(),
          correctIndex: this.#question().correctIndex,
          answeredIndex: this.#answers.get(playerId) ?? null,
          gained: score.delta,
          score: score.score,
        };
      case 'final':
        return {
          phase: 'final',
          rank: standing?.rank ?? playerCount,
          score: score.score,
          correct: score.correct,
          total: this.#questions.length,
          playerCount,
        };
    }
  }
}
