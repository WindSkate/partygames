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
  { text: 'Q1', options: ['a', 'b', 'c', 'd'], correctIndex: 1, image: null, audio: null },
  {
    text: 'Q2',
    options: ['a', 'b', 'c', 'd'],
    correctIndex: 2,
    image: `uploads/${'a'.repeat(64)}.png`,
    audio: `uploads/${'b'.repeat(64)}.mp3`,
  },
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
const pick = (questionIndex: number, optionIndex: number) =>
  ({ type: 'pick', questionIndex, optionIndex }) as const;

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

  it('sends media URLs of a question to the screen and the phones', () => {
    const { game, screen, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    expect(screen()).toMatchObject({ phase: 'question', image: null, audio: null });
    vi.advanceTimersByTime(10_000 + PHASE_MS.reveal + PHASE_MS.leaderboard);
    const media = {
      image: `/media/uploads/${'a'.repeat(64)}.png`,
      audio: `/media/uploads/${'b'.repeat(64)}.mp3`,
    };
    expect(screen()).toMatchObject({ phase: 'question', index: 1, ...media });
    expect(playerView('a')).toMatchObject({ phase: 'question', index: 1, ...media });
  });

  it('reveals early once every connected player answered, and scores by speed', () => {
    const { game, screen, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    vi.advanceTimersByTime(5_000);
    game.input('a', answer(0, 1));
    expect(screen()).toMatchObject({ phase: 'question', answered: ['a'] });
    expect(playerView('a')).toMatchObject({ phase: 'question', answeredIndex: 1 });
    game.input('b', answer(0, 0));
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
    game.input('a', answer(1, 1));
    expect(playerView('a')).toMatchObject({ answeredIndex: null });
    game.input('a', answer(0, 0));
    game.input('a', answer(0, 1));
    expect(playerView('a')).toMatchObject({ answeredIndex: 0 });
    vi.advanceTimersByTime(10_000);
    game.input('b', answer(0, 1));
    expect(playerView('b')).toMatchObject({ phase: 'reveal', answeredIndex: null });
  });

  it('does not wait for disconnected players', () => {
    const { game, screen } = setup([player('a', 'Аня'), player('b', 'Боря', false)]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', answer(0, 1));
    expect(screen()?.phase).toBe('reveal');
  });

  it('lets a late joiner answer only from the next question', () => {
    const { game, playerView } = setup([player('a', 'Аня')]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.setPlayers([player('a', 'Аня'), player('c', 'Вера')]);
    expect(playerView('c')).toMatchObject({ phase: 'question', canAnswer: false });
    game.input('c', answer(0, 1));
    expect(playerView('c')).toMatchObject({ answeredIndex: null });
    game.input('a', answer(0, 1));
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    expect(playerView('c')).toMatchObject({ phase: 'question', index: 1, canAnswer: true });
  });

  it('ignores players who left when picking the late joiner score', () => {
    const { game, playerView } = setup([player('a', 'Аня'), player('b', 'Боря')]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', answer(0, 1));
    game.input('b', answer(0, 0));
    const aScore = (playerView('a') as { score: number }).score;
    expect(aScore).toBeGreaterThan(0);
    // Боря scored nothing and left; he stays in the standings but does not set the bar.
    game.setPlayers([player('a', 'Аня')]);
    game.setPlayers([player('a', 'Аня'), player('c', 'Вера')]);
    expect(playerView('c')).toMatchObject({ score: aScore });
  });

  it('starts a late joiner level with the last player', () => {
    const { game, playerView } = setup([player('a', 'Аня'), player('b', 'Боря')]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', answer(0, 1));
    game.input('b', answer(0, 1));
    const lowest = Math.min(
      (playerView('a') as { score: number }).score,
      (playerView('b') as { score: number }).score,
    );
    expect(lowest).toBeGreaterThan(0);
    game.setPlayers([player('a', 'Аня'), player('b', 'Боря'), player('c', 'Вера')]);
    expect(playerView('c')).toMatchObject({ phase: 'reveal', score: lowest, gained: 0 });
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    expect(playerView('c')).toMatchObject({ phase: 'question', canAnswer: true, score: lowest });
  });

  it('ranks the final standings', () => {
    const { game, finished } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('b', answer(0, 1));
    game.input('a', answer(0, 0));
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    game.input('b', answer(1, 2));
    game.input('a', answer(1, 2));
    vi.advanceTimersByTime(PHASE_MS.reveal);
    expect(finished()?.standings.map((s) => [s.name, s.rank, s.correct])).toEqual([
      ['Боря', 1, 2],
      ['Аня', 2, 1],
    ]);
  });

  it('counts an unconfirmed pick when time runs out, without the speed bonus', () => {
    const { game, screen, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', pick(0, 0));
    game.input('a', pick(0, 1));
    game.input('b', pick(0, 3));
    // Picks are private: the screen still waits for everyone and nothing is revealed early.
    expect(screen()).toMatchObject({ phase: 'question', answered: [] });
    expect(playerView('a')).toMatchObject({ answeredIndex: null, pickedIndex: 1 });
    vi.advanceTimersByTime(10_000);
    expect(screen()).toMatchObject({ phase: 'reveal', picks: [[], ['a'], [], ['b']] });
    expect(playerView('a')).toMatchObject({ answeredIndex: 1, gained: 500, score: 500 });
    expect(playerView('b')).toMatchObject({ answeredIndex: 3, gained: 0 });
  });

  it('keeps the confirmed answer over a later pick', () => {
    const { game, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', pick(0, 0));
    game.input('a', answer(0, 1));
    game.input('a', pick(0, 2));
    vi.advanceTimersByTime(10_000);
    expect(playerView('a')).toMatchObject({ phase: 'reveal', answeredIndex: 1, gained: 1000 });
  });

  it('keeps a player who left mid-game in the standings with their points', () => {
    const { game, finished, playerView } = setup([
      player('a', 'Аня'),
      player('b', 'Боря'),
      player('c', 'Вера'),
    ]);
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', answer(0, 1));
    game.input('b', answer(0, 1));
    game.input('c', answer(0, 0));
    // Боря leaves during the leaderboard after scoring on the first question.
    game.setPlayers([player('a', 'Аня'), player('c', 'Вера')]);
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    game.input('a', answer(1, 0));
    game.input('c', answer(1, 0));
    vi.advanceTimersByTime(PHASE_MS.reveal);
    expect(finished()?.standings.map((s) => [s.name, s.rank, s.score, s.left])).toEqual([
      ['Аня', 1, 1000, false],
      ['Боря', 1, 1000, true],
      ['Вера', 3, 0, false],
    ]);
    expect(playerView('c')).toMatchObject({ phase: 'final', rank: 3, playerCount: 3 });
  });

  it('gives a player who comes back under the same id their place and score', () => {
    const { game, finished, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('a', answer(0, 0));
    game.input('b', answer(0, 1));
    game.setPlayers([player('a', 'Аня')]);
    game.setPlayers([player('a', 'Аня'), player('b', 'Боря')]);
    expect(playerView('b')).toMatchObject({ score: 1000 });
    vi.advanceTimersByTime(PHASE_MS.reveal + PHASE_MS.leaderboard);
    game.input('a', answer(1, 0));
    game.input('b', answer(1, 2));
    vi.advanceTimersByTime(PHASE_MS.reveal);
    expect(finished()?.standings.map((s) => [s.playerId, s.score, s.left])).toEqual([
      ['b', 2000, false],
      ['a', 0, false],
    ]);
  });

  it('lets a player who comes back mid-question still answer it', () => {
    const { game, playerView } = setup();
    game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    game.input('b', pick(0, 1));
    game.setPlayers([player('a', 'Аня')]);
    game.setPlayers([player('a', 'Аня'), player('b', 'Боря')]);
    expect(playerView('b')).toMatchObject({ phase: 'question', canAnswer: true, pickedIndex: 1 });
    vi.advanceTimersByTime(10_000);
    expect(playerView('b')).toMatchObject({ phase: 'reveal', answeredIndex: 1, gained: 500 });
  });
});
