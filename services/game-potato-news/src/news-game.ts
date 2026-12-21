import {
  NEWS_FINAL_HAND_SIZE,
  NEWS_HAND_SIZE,
  NEWS_QUESTIONS_PER_ROUND,
  headlineText,
  type GameEvent,
  type NewsHeadline,
  type NewsInput,
  type NewsPlayerView,
  type NewsResultHeadline,
  type NewsResults,
  type NewsScreenView,
  type NewsSection,
  type NewsStanding,
  type NewsStory,
  type NewsTile,
  type NewsTutorialStepId,
  type NewsWord,
  type PlayerPublic,
  type Speech,
} from '@freepotato/protocol';
import type { NewsContent, TutorialStep } from './content.ts';
import { rank, scoreRound, type RoundOutcome } from './scoring.ts';
import {
  dealHands,
  fillQuestion,
  isPrintable,
  printTiles,
  shuffle,
  tokenize,
  type HandWord,
  type SourcedWord,
} from './words.ts';

export interface NewsConfig {
  rounds: number;
  interviewMs: number;
  layoutMs: number;
  /** Headlines and tutorial steps are read aloud (when the speech service answers). */
  voice: boolean;
  /** Each rule is explained right before it matters, the first time. */
  tutorial: boolean;
}

/** Speech for a text, or null when there is none (service down, too slow, failed). */
export type Speak = (text: string) => Promise<Speech | null>;

/** Durations of the phases that are not lobby settings. */
export const PHASE_MS = {
  intro: 6000,
  /** Printing covers speech synthesis: it ends when every headline's speech is ready, or at this. */
  printing: 3000,
  /** …but not before this, so the printing is seen. */
  printingMin: 1500,
  /** Each headline on the screen without speech. */
  press: 5000,
  /** With speech: its duration plus this pause, and at least `pressMin`. */
  pressAfterSpeech: 1000,
  pressMin: 4000,
  vote: 25_000,
  result: 12_000,
  standings: 6000,
  /** The final round's layout is this much longer. */
  finalLayoutBonus: 30_000,
  /** A tutorial step without speech. */
  tutorial: 8000,
  /** A tutorial step with speech: its duration plus this pause. */
  tutorialAfterSpeech: 1500,
  /**
   * A player who drops out is still waited for this long before a phase ends
   * early without them: a reloaded page or a locked screen comes back quickly.
   */
  awayGrace: 15_000,
} as const;

/** The section of the last round. */
export const FINAL_SECTION = { section: 'ГЛАВНАЯ НОВОСТЬ', leadIn: null } as const;
const FALLBACK_SECTION = { section: 'СРОЧНО', leadIn: null } as const;

type Phase =
  | 'tutorial'
  | 'intro'
  | 'interview'
  | 'layout'
  | 'printing'
  | 'press'
  | 'vote'
  | 'result'
  | 'standings'
  | 'final';

interface Headline {
  id: string;
  authorId: string;
  leadIn: string | null;
  /** With sources; hidden from views until the result. */
  words: NewsWord[];
}

interface Round {
  index: number;
  section: NewsSection;
  /** Players present when the round started: only they give an interview. */
  interviewees: Set<string>;
  questions: Map<string, string[]>;
  answers: Map<string, (string | null)[]>;
  answerDrafts: Map<string, { questionIndex: number; text: string }>;
  /** Hands by player: only players who gave the interview and are still here get one. */
  hands: Map<string, HandWord[]>;
  drafts: Map<string, NewsTile[]>;
  submitted: Set<string>;
  /** In press order. */
  headlines: Headline[];
  /** Speech by headline id; a missing entry is still being synthesized. */
  speech: Map<string, Speech | null>;
  printedAt: number;
  pressIndex: number;
  /** Players who may vote: present at the vote and with someone else's headline to pick. */
  voters: Set<string>;
  votes: Map<string, string>;
  outcome: RoundOutcome | null;
}

interface Score {
  score: number;
  /** Points of the last round. */
  delta: number;
  roundAuthor: number;
  roundSource: number;
  /** Source points over the game. */
  sourceTotal: number;
}

/**
 * One running Potato News game in one room. The server owns every timer; each
 * change publishes full views for the screen and the players.
 */
export class NewsGame {
  readonly #roomCode: string;
  readonly #config: NewsConfig;
  readonly #content: NewsContent;
  readonly #emit: (events: GameEvent[]) => void;
  readonly #random: () => number;
  readonly #speak: Speak | undefined;
  readonly #cachedSpeech: ((text: string) => Speech | null) | undefined;
  #captainId: string | null;
  readonly #storeIssue: ((results: NewsResults) => Promise<number>) | undefined;
  #issue: number | null = null;
  #stopped = false;
  /** Tutorial steps already told (or passed over), and whether the captain skipped the rest. */
  readonly #taught = new Set<NewsTutorialStepId>();
  #tutorialSkipped = false;
  /** The step on the screen and what comes after it. */
  #lesson: { step: TutorialStep; speech: Speech | null; then: () => void } | null = null;
  #players: PlayerPublic[];
  /** Players who left the room mid-game; they stay in the standings. */
  readonly #departed = new Map<string, PlayerPublic>();
  /** When each disconnected player dropped out. */
  readonly #awaySince = new Map<string, number>();
  #graceTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #scores = new Map<string, Score>();
  #phase: Phase = 'intro';
  #deadline = 0;
  #durationMs = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #rounds: Round[] = [];
  #questionDeck: string[] = [];
  readonly #sections: NewsSection[];

  constructor(params: {
    roomCode: string;
    players: PlayerPublic[];
    content: NewsContent;
    config: NewsConfig;
    emit: (events: GameEvent[]) => void;
    random?: () => number;
    /** Reads headlines aloud; without it the press is silent. */
    speak?: Speak;
    /** Speech already synthesized for a text (tutorial scripts are prepared ahead). */
    cachedSpeech?: (text: string) => Speech | null;
    captainId?: string | null;
    /** Stores the finished issue; resolves to its number. */
    archive?: (results: NewsResults) => Promise<number>;
  }) {
    if (params.content.questions.length === 0) throw new Error('Potato News needs questions');
    this.#roomCode = params.roomCode;
    this.#players = params.players;
    this.#content = params.content;
    this.#config = params.config;
    this.#emit = params.emit;
    this.#random = params.random ?? Math.random;
    this.#speak = params.speak;
    this.#cachedSpeech = params.cachedSpeech;
    this.#captainId = params.captainId ?? null;
    this.#storeIssue = params.archive;
    const rubrics = shuffle(this.#content.rubrics, this.#random);
    this.#sections = Array.from({ length: this.#config.rounds }, (_, index) =>
      index === this.#config.rounds - 1
        ? { ...FINAL_SECTION, final: true }
        : { ...(rubrics[index % Math.max(rubrics.length, 1)] ?? FALLBACK_SECTION), final: false },
    );
  }

  start(): void {
    // The welcome step takes the place of the intro.
    if (this.#teach('welcome', () => this.#startRound(0))) return;
    this.#phase = 'intro';
    this.#setDeadline(PHASE_MS.intro);
    this.#publish();
    this.#schedule(PHASE_MS.intro, () => this.#startRound(0));
  }

  stop(): void {
    this.#stopped = true;
    clearTimeout(this.#timer);
    clearTimeout(this.#graceTimer);
  }

  setPlayers(players: PlayerPublic[], captainId: string | null = this.#captainId): void {
    this.#captainId = captainId;
    const present = new Set(players.map((player) => player.id));
    const known = new Set(this.#everyone().map((player) => player.id));
    const startScore = this.#lateJoinScore();
    for (const player of this.#players) {
      if (!present.has(player.id)) this.#departed.set(player.id, { ...player, connected: false });
    }
    for (const id of present) this.#departed.delete(id);
    const now = Date.now();
    for (const player of players) {
      if (player.connected) this.#awaySince.delete(player.id);
      else if (!this.#awaySince.has(player.id)) this.#awaySince.set(player.id, now);
    }
    // Late joiners start level with the last player still in the game, not hopelessly behind.
    for (const player of players) {
      if (!known.has(player.id))
        this.#scores.set(player.id, { ...emptyScore(), score: startScore });
    }
    this.#players = players;
    if (!this.#advanceIfEveryoneDone()) this.#publish();
  }

  input(playerId: string, input: NewsInput): void {
    if (input.type === 'tutorial') {
      this.#tutorialInput(playerId, input.action);
      return;
    }
    const round = this.#round();
    if (!round || input.round !== round.index) return;
    switch (input.type) {
      case 'answer':
      case 'answer-draft':
        this.#answer(round, playerId, input);
        return;
      case 'draft':
      case 'submit':
        this.#layoutInput(round, playerId, input.tiles, input.type === 'submit');
        return;
      case 'vote':
        this.#vote(round, playerId, input.headlineId);
        return;
    }
  }

  #answer(
    round: Round,
    playerId: string,
    input: Extract<NewsInput, { type: 'answer' | 'answer-draft' }>,
  ): void {
    const answers = round.answers.get(playerId);
    if (
      this.#phase !== 'interview' ||
      !answers ||
      answers[input.questionIndex] !== null ||
      input.questionIndex >= answers.length
    ) {
      return;
    }
    if (input.type === 'answer-draft') {
      round.answerDrafts.set(playerId, { questionIndex: input.questionIndex, text: input.text });
      this.#emit([this.#playerEvent(playerId)]);
      return;
    }
    answers[input.questionIndex] = input.text.trim();
    round.answerDrafts.delete(playerId);
    if (!this.#advanceIfEveryoneDone())
      this.#emit([this.#screenEvent(), this.#playerEvent(playerId)]);
  }

  #layoutInput(round: Round, playerId: string, tiles: NewsTile[], submit: boolean): void {
    const hand = round.hands.get(playerId);
    if (this.#phase !== 'layout' || !hand || round.submitted.has(playerId)) return;
    const words = printTiles(tiles, hand);
    if (!words) return;
    round.drafts.set(playerId, tiles);
    if (!submit) {
      this.#emit([this.#playerEvent(playerId)]);
      return;
    }
    if (!isPrintable(tiles, words)) return;
    round.submitted.add(playerId);
    if (!this.#advanceIfEveryoneDone())
      this.#emit([this.#screenEvent(), this.#playerEvent(playerId)]);
  }

  #vote(round: Round, playerId: string, headlineId: string): void {
    const headline = round.headlines.find((candidate) => candidate.id === headlineId);
    if (
      this.#phase !== 'vote' ||
      !round.voters.has(playerId) ||
      round.votes.has(playerId) ||
      !headline ||
      headline.authorId === playerId
    ) {
      return;
    }
    round.votes.set(playerId, headlineId);
    if (!this.#advanceIfEveryoneDone())
      this.#emit([this.#screenEvent(), this.#playerEvent(playerId)]);
  }

  /**
   * Tells a tutorial step before `then`, if the tutorial is on, the step is
   * enabled and it was not told yet. True when the step started (and `then`
   * waits for it).
   */
  #teach(id: NewsTutorialStepId, then: () => void): boolean {
    if (!this.#config.tutorial || this.#tutorialSkipped || this.#taught.has(id)) return false;
    this.#taught.add(id);
    const step = this.#content.tutorial.find((candidate) => candidate.step === id);
    if (!step) return false;
    const speech = this.#config.voice
      ? (step.recording ?? this.#cachedSpeech?.(step.script) ?? null)
      : null;
    this.#lesson = { step, speech, then };
    this.#phase = 'tutorial';
    const duration = speech ? speech.durationMs + PHASE_MS.tutorialAfterSpeech : PHASE_MS.tutorial;
    this.#setDeadline(duration);
    this.#publish();
    this.#schedule(duration, () => this.#endLesson());
    return true;
  }

  #endLesson(): void {
    const lesson = this.#lesson;
    this.#lesson = null;
    lesson?.then();
  }

  /** Only the captain moves the tutorial on: this step, or every step left. */
  #tutorialInput(playerId: string, action: 'next' | 'skip'): void {
    if (this.#phase !== 'tutorial' || playerId !== this.#captainId) return;
    if (action === 'skip') this.#tutorialSkipped = true;
    clearTimeout(this.#timer);
    this.#endLesson();
  }

  /**
   * Ends interview, layout or vote early once every player who takes part is
   * done. A player who dropped out is waited for a short grace time, then no more.
   */
  #advanceIfEveryoneDone(): boolean {
    const round = this.#round();
    if (!round) return false;
    const now = Date.now();
    let recheckIn = Infinity;
    const waited = (player: PlayerPublic) => {
      if (player.connected) return true;
      // Away since before anyone noticed (already at the start): not waited for.
      const left = (this.#awaySince.get(player.id) ?? 0) + PHASE_MS.awayGrace - now;
      if (left > 0) recheckIn = Math.min(recheckIn, left);
      return left > 0;
    };
    const done = (eligible: (id: string) => boolean, finished: (id: string) => boolean) => {
      const waitingFor = this.#players.filter((player) => eligible(player.id) && waited(player));
      const ready = waitingFor.length > 0 && waitingFor.every((player) => finished(player.id));
      const present = waitingFor.filter((player) => player.connected);
      // Everyone here is done and only someone who dropped out is missing: look again later.
      if (!ready && present.length > 0 && present.every((player) => finished(player.id))) {
        clearTimeout(this.#graceTimer);
        this.#graceTimer = setTimeout(() => {
          if (!this.#advanceIfEveryoneDone()) this.#publish();
        }, recheckIn);
      }
      return ready;
    };
    if (
      this.#phase === 'interview' &&
      done(
        (id) => round.interviewees.has(id),
        (id) => (round.answers.get(id) ?? []).every((answer) => answer !== null),
      )
    ) {
      this.#startLayout();
      return true;
    }
    if (
      this.#phase === 'layout' &&
      done(
        (id) => round.hands.has(id),
        (id) => round.submitted.has(id),
      )
    ) {
      this.#print();
      return true;
    }
    if (
      this.#phase === 'vote' &&
      done(
        (id) => round.voters.has(id),
        (id) => round.votes.has(id),
      )
    ) {
      this.#result();
      return true;
    }
    return false;
  }

  #startRound(index: number): void {
    if (index === 0 && this.#teach('interview', () => this.#startRound(index))) return;
    if (
      index > 0 &&
      this.#sections[index]?.final &&
      this.#teach('final', () => this.#startRound(index))
    ) {
      return;
    }
    const section = this.#sections[index] ?? { ...FALLBACK_SECTION, final: false };
    const round: Round = {
      index,
      section,
      interviewees: new Set(this.#players.map((player) => player.id)),
      questions: new Map(),
      answers: new Map(),
      answerDrafts: new Map(),
      hands: new Map(),
      drafts: new Map(),
      submitted: new Set(),
      headlines: [],
      speech: new Map(),
      printedAt: 0,
      pressIndex: 0,
      voters: new Set(),
      votes: new Map(),
      outcome: null,
    };
    for (const player of this.#players) {
      const others = this.#players.filter((other) => other.id !== player.id);
      const questions = Array.from({ length: NEWS_QUESTIONS_PER_ROUND }, () => {
        const other = others[Math.floor(this.#random() * others.length)];
        return fillQuestion(this.#drawQuestion(), other?.name ?? 'сосед');
      });
      round.questions.set(player.id, questions);
      round.answers.set(
        player.id,
        questions.map(() => null),
      );
    }
    for (const score of this.#scores.values()) {
      score.delta = 0;
      score.roundAuthor = 0;
      score.roundSource = 0;
    }
    this.#rounds.push(round);
    this.#phase = 'interview';
    this.#setDeadline(this.#config.interviewMs);
    this.#publish();
    this.#schedule(this.#config.interviewMs, () => this.#startLayout());
  }

  #drawQuestion(): string {
    if (this.#questionDeck.length === 0) {
      this.#questionDeck = shuffle(this.#content.questions, this.#random);
    }
    return this.#questionDeck.pop() ?? '';
  }

  #startLayout(): void {
    const round = this.#round();
    if (!round) return;
    if (this.#teach('layout', () => this.#startLayout())) return;
    // Text typed but not sent counts as the answer when time runs out.
    for (const [playerId, draft] of round.answerDrafts) {
      const answers = round.answers.get(playerId);
      if (answers && answers[draft.questionIndex] === null && draft.text.trim() !== '') {
        answers[draft.questionIndex] = draft.text.trim();
      }
    }
    round.answerDrafts.clear();

    const words = new Map<string, string[]>();
    for (const [playerId, answers] of round.answers) {
      const tokens = tokenize(answers.filter((answer) => answer !== null).join(' '));
      if (tokens.length > 0) words.set(playerId, tokens);
    }
    const present = new Set(this.#players.map((player) => player.id));
    round.hands = dealHands({
      playerIds: [...round.interviewees].filter((id) => present.has(id)),
      words,
      archive: this.#archive(),
      reserve: this.#content.reserve,
      size: round.section.final ? NEWS_FINAL_HAND_SIZE : NEWS_HAND_SIZE,
      random: this.#random,
    });

    const duration = this.#config.layoutMs + (round.section.final ? PHASE_MS.finalLayoutBonus : 0);
    this.#phase = 'layout';
    this.#setDeadline(duration);
    this.#publish();
    this.#schedule(duration, () => this.#print());
  }

  /** Hand words of the previous round's main stories, which may come back as archive words. */
  #archive(): SourcedWord[] {
    const previous = this.#rounds.at(-2);
    if (!previous?.outcome) return [];
    const words = new Map<string, SourcedWord>();
    for (const headline of previous.headlines) {
      if (!previous.outcome.mainStories.has(headline.id)) continue;
      for (const word of headline.words) {
        if (word.sourceId !== null)
          words.set(word.text, { text: word.text, sourceId: word.sourceId });
      }
    }
    return [...words.values()];
  }

  #print(): void {
    const round = this.#round();
    if (!round) return;
    // A valid draft is printed when time runs out.
    for (const [playerId, tiles] of round.drafts) {
      const hand = round.hands.get(playerId);
      const words = hand ? printTiles(tiles, hand) : null;
      if (words && isPrintable(tiles, words)) round.submitted.add(playerId);
    }
    const authors = shuffle([...round.submitted], this.#random);
    round.headlines = authors.map((authorId, index) => {
      const hand = round.hands.get(authorId) ?? [];
      return {
        id: `h${String(round.index)}-${String(index)}`,
        authorId,
        leadIn: round.section.leadIn,
        words: printTiles(round.drafts.get(authorId) ?? [], hand) ?? [],
      };
    });
    if (round.headlines.length === 0) {
      this.#afterRound();
      return;
    }
    this.#phase = 'printing';
    round.printedAt = Date.now();
    this.#setDeadline(PHASE_MS.printing);
    this.#publish();
    this.#schedule(PHASE_MS.printing, () => this.#press(0));
    const speak = this.#config.voice ? this.#speak : undefined;
    if (!speak) return;
    for (const headline of round.headlines) {
      speak(headlineText(headline)).then(
        (speech) => this.#speechReady(round, headline.id, speech),
        () => this.#speechReady(round, headline.id, null),
      );
    }
  }

  /** Speech that comes after its headline's turn is simply not played. */
  #speechReady(round: Round, headlineId: string, speech: Speech | null): void {
    if (this.#stopped || this.#round() !== round) return;
    round.speech.set(headlineId, speech);
    const everyone = round.headlines.every((headline) => round.speech.has(headline.id));
    if (this.#phase !== 'printing' || !everyone) return;
    const wait = Math.max(0, round.printedAt + PHASE_MS.printingMin - Date.now());
    this.#setDeadline(wait);
    this.#schedule(wait, () => this.#press(0));
  }

  #press(index: number): void {
    const round = this.#round();
    if (!round) return;
    round.pressIndex = index;
    this.#phase = 'press';
    const speech = round.speech.get(round.headlines[index]?.id ?? '');
    const duration = speech
      ? Math.max(PHASE_MS.pressMin, speech.durationMs + PHASE_MS.pressAfterSpeech)
      : PHASE_MS.press;
    this.#setDeadline(duration);
    this.#publish();
    const last = index >= round.headlines.length - 1;
    this.#schedule(duration, () => (last ? this.#startVote() : this.#press(index + 1)));
  }

  #startVote(): void {
    const round = this.#round();
    if (!round) return;
    for (const player of this.#players) {
      if (round.headlines.some((headline) => headline.authorId !== player.id)) {
        round.voters.add(player.id);
      }
    }
    if (round.voters.size === 0) {
      this.#result();
      return;
    }
    if (this.#teach('vote', () => this.#startVote())) return;
    this.#phase = 'vote';
    this.#setDeadline(PHASE_MS.vote);
    this.#publish();
    this.#schedule(PHASE_MS.vote, () => this.#result());
  }

  #result(): void {
    const round = this.#round();
    if (!round) return;
    if (this.#teach('scoring', () => this.#result())) return;
    round.outcome = scoreRound({
      headlines: round.headlines.map((headline) => ({
        id: headline.id,
        authorId: headline.authorId,
        sourceIds: headline.words.map((word) => word.sourceId),
      })),
      votes: round.votes,
      final: round.section.final,
    });
    for (const [playerId, points] of round.outcome.points) {
      const score = this.#score(playerId);
      score.roundAuthor = points.author;
      score.roundSource = points.source;
      score.delta = points.author + points.source;
      score.score += score.delta;
      score.sourceTotal += points.source;
    }
    this.#phase = 'result';
    this.#setDeadline(PHASE_MS.result);
    this.#publish();
    this.#schedule(PHASE_MS.result, () => this.#afterRound());
  }

  #afterRound(): void {
    const round = this.#round();
    if (!round || round.index >= this.#config.rounds - 1) {
      this.#finish();
      return;
    }
    this.#phase = 'standings';
    this.#setDeadline(PHASE_MS.standings);
    this.#publish();
    this.#schedule(PHASE_MS.standings, () => this.#startRound(round.index + 1));
  }

  #finish(): void {
    this.#phase = 'final';
    clearTimeout(this.#timer);
    const results: NewsResults = { standings: this.#standings(), stories: this.#stories() };
    this.#emit([...this.#events(), { type: 'finished', roomCode: this.#roomCode, results }]);
    // The number comes a moment later; the front page shows it once it is known.
    this.#storeIssue?.(results)
      .then((issue) => {
        this.#issue = issue;
        if (!this.#stopped && this.#phase === 'final') this.#emit([this.#screenEvent()]);
      })
      .catch((error: unknown) =>
        console.error('[game-potato-news] storing the issue failed', error),
      );
  }

  #setDeadline(ms: number): void {
    this.#durationMs = ms;
    this.#deadline = Date.now() + ms;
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

  #round(): Round | undefined {
    return this.#rounds.at(-1);
  }

  #score(playerId: string): Score {
    let score = this.#scores.get(playerId);
    if (!score) {
      score = emptyScore();
      this.#scores.set(playerId, score);
    }
    return score;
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

  #standings(): NewsStanding[] {
    return rank(
      this.#everyone().map((player) => {
        const score = this.#score(player.id);
        return {
          playerId: player.id,
          name: player.name,
          colorIndex: player.colorIndex,
          score: score.score,
          delta: score.delta,
          sourcePoints: score.sourceTotal,
          left: this.#departed.has(player.id),
        };
      }),
    );
  }

  /** Headlines of a round with votes and sources, most votes first. */
  #resultHeadlines(round: Round): NewsResultHeadline[] {
    const outcome = round.outcome;
    const headlines = round.headlines.map((headline) => ({
      id: headline.id,
      leadIn: headline.leadIn,
      words: headline.words,
      authorId: headline.authorId,
      voterIds: [...round.votes].filter(([, id]) => id === headline.id).map(([voter]) => voter),
      mainStory: outcome?.mainStories.has(headline.id) ?? false,
      points: outcome?.headlinePoints.get(headline.id) ?? 0,
    }));
    return headlines.sort((a, b) => b.voterIds.length - a.voterIds.length);
  }

  /** Main stories of the issue: the final round first, then the rounds in order. */
  #stories(): NewsStory[] {
    const stories = this.#rounds.flatMap((round) =>
      this.#resultHeadlines(round)
        .filter((headline) => headline.mainStory)
        .map((headline) => ({ ...headline, round: round.index, section: round.section.section })),
    );
    const last = this.#config.rounds - 1;
    return [
      ...stories.filter((story) => story.round === last),
      ...stories.filter((story) => story.round !== last),
    ];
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

  #screenView(): NewsScreenView {
    const round = this.#round();
    if (this.#phase === 'tutorial' && this.#lesson) {
      const { step, speech } = this.#lesson;
      return {
        phase: 'tutorial',
        step: step.step,
        title: step.title,
        lines: step.lines,
        speech,
        deadline: this.#deadline,
        durationMs: this.#durationMs,
      };
    }
    // A step without its lesson cannot happen; it would show the intro.
    if (this.#phase === 'intro' || this.#phase === 'tutorial' || !round) {
      return {
        phase: 'intro',
        rounds: this.#config.rounds,
        voice: this.#config.voice,
        deadline: this.#deadline,
      };
    }
    const progress = { round: round.index, rounds: this.#config.rounds };
    const timed = { deadline: this.#deadline, durationMs: this.#durationMs };
    switch (this.#phase) {
      case 'interview':
        return {
          phase: 'interview',
          ...progress,
          ...timed,
          players: this.#players.filter((player) => round.interviewees.has(player.id)),
          done: [...round.answers]
            .filter(([, answers]) => answers.every((answer) => answer !== null))
            .map(([id]) => id),
        };
      case 'layout':
        return {
          phase: 'layout',
          ...progress,
          ...timed,
          ...round.section,
          players: this.#players.filter((player) => round.hands.has(player.id)),
          submitted: [...round.submitted],
        };
      case 'printing':
        return { phase: 'printing', ...progress, ...round.section, deadline: this.#deadline };
      case 'press': {
        const headline = round.headlines[round.pressIndex];
        return {
          phase: 'press',
          ...progress,
          ...round.section,
          index: round.pressIndex,
          total: round.headlines.length,
          headline: headline ? anonymous(headline) : { id: '', leadIn: null, words: [] },
          speech: round.speech.get(headline?.id ?? '') ?? null,
          deadline: this.#deadline,
        };
      }
      case 'vote':
        return {
          phase: 'vote',
          ...progress,
          ...timed,
          ...round.section,
          headlines: round.headlines.map(anonymous),
          players: this.#players.filter((player) => round.voters.has(player.id)),
          voted: [...round.votes.keys()],
        };
      case 'result':
        return {
          phase: 'result',
          ...progress,
          ...round.section,
          headlines: this.#resultHeadlines(round),
          players: this.#everyone(),
          deadline: this.#deadline,
        };
      case 'standings':
        return {
          phase: 'standings',
          ...progress,
          standings: this.#standings(),
          deadline: this.#deadline,
        };
      case 'final': {
        const standings = this.#standings();
        const bestSource = Math.max(0, ...standings.map((entry) => entry.sourcePoints));
        return {
          phase: 'final',
          issue: this.#issue,
          standings,
          stories: this.#stories(),
          players: this.#everyone(),
          editorIds: standings
            .filter((entry) => entry.rank === 1 && entry.score > 0)
            .map((entry) => entry.playerId),
          bestSourceIds:
            bestSource > 0
              ? standings
                  .filter((entry) => entry.sourcePoints === bestSource)
                  .map((entry) => entry.playerId)
              : [],
        };
      }
    }
  }

  #playerView(playerId: string): NewsPlayerView {
    const round = this.#round();
    if (this.#phase === 'tutorial' && this.#lesson) {
      const { step } = this.#lesson;
      return {
        phase: 'tutorial',
        step: step.step,
        title: step.title,
        lines: step.lines,
        captain: playerId === this.#captainId,
      };
    }
    // A step without its lesson cannot happen; it would show the intro.
    if (this.#phase === 'intro' || this.#phase === 'tutorial' || !round) {
      return { phase: 'intro', rounds: this.#config.rounds, deadline: this.#deadline };
    }
    const progress = { round: round.index, rounds: this.#config.rounds };
    const timed = { deadline: this.#deadline, durationMs: this.#durationMs };
    const own = round.headlines.find((headline) => headline.authorId === playerId);
    const score = this.#score(playerId);
    switch (this.#phase) {
      case 'interview': {
        const answers = round.answers.get(playerId) ?? [];
        const draft = round.answerDrafts.get(playerId);
        const current = answers.indexOf(null);
        return {
          phase: 'interview',
          ...progress,
          ...timed,
          canPlay: round.interviewees.has(playerId),
          questions: round.questions.get(playerId) ?? [],
          answers,
          draft: draft && draft.questionIndex === current ? draft.text : '',
        };
      }
      case 'layout':
        return {
          phase: 'layout',
          ...progress,
          ...timed,
          ...round.section,
          canPlay: round.hands.has(playerId),
          hand: (round.hands.get(playerId) ?? []).map((word) => ({ id: word.id, text: word.text })),
          tiles: round.drafts.get(playerId) ?? [],
          submitted: round.submitted.has(playerId),
        };
      case 'vote':
        return {
          phase: 'vote',
          ...progress,
          ...timed,
          canVote: round.voters.has(playerId),
          options: round.headlines
            .map((headline, index) => ({ ...anonymous(headline), number: index + 1 }))
            .filter((_, index) => round.headlines[index]?.authorId !== playerId),
          votedId: round.votes.get(playerId) ?? null,
        };
      case 'result':
        return {
          phase: 'result',
          ...progress,
          headline: own ? anonymous(own) : null,
          votes: own ? (round.outcome?.votes.get(own.id) ?? 0) : 0,
          mainStory: own ? (round.outcome?.mainStories.has(own.id) ?? false) : false,
          authorPoints: score.roundAuthor,
          sourcePoints: score.roundSource,
          score: score.score,
        };
      case 'final': {
        const standings = this.#standings();
        const standing = standings.find((entry) => entry.playerId === playerId);
        const bestSource = Math.max(0, ...standings.map((entry) => entry.sourcePoints));
        return {
          phase: 'final',
          rank: standing?.rank ?? standings.length,
          score: score.score,
          playerCount: standings.length,
          editor: standing?.rank === 1 && score.score > 0,
          bestSource: bestSource > 0 && score.sourceTotal === bestSource,
        };
      }
      case 'printing':
      case 'press':
      case 'standings':
        return { phase: 'watch', ...progress, headline: own ? anonymous(own) : null };
    }
  }
}

function emptyScore(): Score {
  return { score: 0, delta: 0, roundAuthor: 0, roundSource: 0, sourceTotal: 0 };
}

/** A headline without its sources, for the press and the vote. */
function anonymous(headline: Headline): NewsHeadline {
  return {
    id: headline.id,
    leadIn: headline.leadIn,
    words: headline.words.map((word) => ({ ...word, sourceId: null })),
  };
}
