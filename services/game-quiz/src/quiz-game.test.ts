import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GameEvent,
  PlayerPublic,
  QuizPlayerView,
  QuizResults,
  QuizScreenView,
} from '@freepotato/protocol';
import { PHASE_MS, QuizGame, type QuizQuestion } from './quiz-game.ts';

const questions: QuizQuestion[] = [
  { text: 'Q1', options: ['a', 'b', 'c', 'd'], correctIndex: 1 },
  { text: 'Q2', options: ['a', 'b', 'c', 'd'], correctIndex: 2 },
];

const player = (id: string, name: string, connected = true): PlayerPublic => ({
  id,
  name,
  colorIndex: 0,
  connected,
});

function setup(players = [player('a', 'Аня'), player('b', 'Боря')]) {
  const events: GameEvent[] = [];
  const game = new QuizGame({
    roomCode: 'ROOM',
    players,
    questions,
    config: { durationMs: 10_000, speedBonus: true },
    emit: (batch) => events.push(...batch),
  });
  const screen = () => {
    const last = events.findLast((event) => event.type === 'screen-view');
    return last?.type === 'screen-view' ? (last.view as QuizScreenView) : null;
  };
  const playerView = (id: string) => {
    const last = events.findLast((event) => event.type === 'player-view' && event.playerId === id);
    return last?.type === 'player-view' ? (last.view as QuizPlayerView) : null;
  };
  const finished = () => {
    const event = events.find((candidate) => candidate.type === 'finished');
    return event?.type === 'finished' ? (event.results as QuizResults) : null;
  };
  return { game, events, screen, playerView, finished };
}

const answer = (questionIndex: number, optionIndex: number) =>
  ({ type: 'answer', questionIndex, optionIndex }) as const;

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

describe('QuizGame', () => {
  it('goes intro → question → reveal → leaderboard → question → reveal → final', () => {
    const { game, screen, playerView, finished } = setup();
    game.start();
    expect(screen()?.phase).toBe('intro');
    vi.advanceTimersByTime(PHASE_MS.intro);
    expect(screen()).toMatchObject({ phase: 'question', index: 0, deadline: 1_003_000 + 10_000 });
    vi.advanceTimersByTime(10_000);
    expect(screen()?.phase).toBe('reveal');
    vi.advanceTimersByTime(PHASE_MS.reveal);
    expect(screen()?.phase).toBe('leaderboard');
    // Phones keep showing the answer result while the screen shows the table.
    expect(playerView('a')).toMatchObject({ phase: 'reveal', index: 0 });
    vi.advanceTimersByTime(PHASE_MS.leaderboard);
    expect(screen()).toMatchObject({ phase: 'question', index: 1 });
    vi.advanceTimersByTime(10_000 + PHASE_MS.reveal);
    expect(screen()?.phase).toBe('final');
    expect(finished()?.standings).toHaveLength(2);
  });

  it('reveals early once every connected player answered, and scores by speed', () => {
    const { game, screen, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    vi.advanceTimersByTime(5_000);
    game.answer('a', answer(0, 1));
    expect(screen()).toMatchObject({ phase: 'question', answered: ['a'] });
    expect(playerView('a')).toMatchObject({ phase: 'question', answeredIndex: 1 });
    game.answer('b', answer(0, 0));
    expect(screen()).toMatchObject({
      phase: 'reveal',
      correctIndex: 1,
      picks: [['b'], ['a'], [], []],
    });
    expect(playerView('a')).toMatchObject({ phase: 'reveal', gained: 750, score: 750 });
    expect(playerView('b')).toMatchObject({ phase: 'reveal', gained: 0, answeredIndex: 0 });
  });

  it('ignores second answers, answers to other questions and answers after the deadline', () => {
    const { game, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.answer('a', answer(1, 1));
    expect(playerView('a')).toMatchObject({ answeredIndex: null });
    game.answer('a', answer(0, 0));
    game.answer('a', answer(0, 1));
    expect(playerView('a')).toMatchObject({ answeredIndex: 0 });
    vi.advanceTimersByTime(10_000);
    game.answer('b', answer(0, 1));
    expect(playerView('b')).toMatchObject({ phase: 'reveal', answeredIndex: null });
  });

  it('does not wait for disconnected players', () => {
    const { game, screen } = setup([player('a', 'Аня'), player('b', 'Боря', false)]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.answer('a', answer(0, 1));
    expect(screen()?.phase).toBe('reveal');
  });

  it('lets a late joiner answer only from the next question', () => {
    const { game, playerView } = setup([player('a', 'Аня')]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.setPlayers([player('a', 'Аня'), player('c', 'Вера')]);
    expect(playerView('c')).toMatchObject({ phase: 'question', canAnswer: false });
    game.answer('c', answer(0, 1));
    expect(playerView('c')).toMatchObject({ answeredIndex: null });
    game.answer('a', answer(0, 1));
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    expect(playerView('c')).toMatchObject({ phase: 'question', index: 1, canAnswer: true });
  });

  it('ranks the final standings', () => {
    const { game, finished } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.answer('b', answer(0, 1));
    game.answer('a', answer(0, 0));
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    game.answer('b', answer(1, 2));
    game.answer('a', answer(1, 2));
    vi.advanceTimersByTime(PHASE_MS.reveal);
    expect(finished()?.standings.map((s) => [s.name, s.rank, s.correct])).toEqual([
      ['Боря', 1, 2],
      ['Аня', 2, 1],
    ]);
  });
});
