import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GameEvent,
  Speech,
  NewsPlayerView,
  NewsResults,
  NewsScreenView,
  NewsTile,
  PlayerPublic,
} from '@freepotato/protocol';
import type { NewsContent } from './content.ts';
import { FINAL_SECTION, NewsGame, PHASE_MS, type Speak } from './news-game.ts';
import { AUTHOR_POINTS, MAIN_STORY_BONUS, SOURCE_POINTS } from './scoring.ts';

const content: NewsContent = {
  questions: ['Что {player} ел на ужин?', 'Как прошло утро?', 'Чего ты боишься?'],
  rubrics: [{ section: 'НАУКА', leadIn: 'Учёные доказали, что' }],
  reserve: ['картошка', 'кот', 'тапок', 'огурец'],
};

const config = { rounds: 2, interviewMs: 30_000, layoutMs: 60_000, voice: false };

const player = (id: string, name: string, connected = true): PlayerPublic => ({
  id,
  name,
  colorIndex: 0,
  connected,
});

const trio = () => [player('a', 'Аня'), player('b', 'Боря'), player('c', 'Вера')];

function setup(players = trio(), speech?: { speak: Speak; voice?: boolean }) {
  const events: GameEvent[] = [];
  const game = new NewsGame({
    roomCode: 'ROOM',
    players,
    content,
    config: { ...config, voice: speech?.voice ?? speech !== undefined },
    emit: (batch) => events.push(...batch),
    ...(speech && { speak: speech.speak }),
  });
  const screen = () => {
    const last = events.findLast((event) => event.type === 'screen-view');
    return last?.type === 'screen-view' ? (last.view as NewsScreenView) : null;
  };
  const view = (id: string) => {
    const last = events.findLast((event) => event.type === 'player-view' && event.playerId === id);
    return last?.type === 'player-view' ? (last.view as NewsPlayerView) : null;
  };
  const finished = () => {
    const event = events.find((candidate) => candidate.type === 'finished');
    return event?.type === 'finished' ? (event.results as NewsResults) : null;
  };
  return { game, events, screen, view, finished };
}

type Setup = ReturnType<typeof setup>;

/** Every player answers with ten words of their own: «a1 a2 … a5», «a6 … a10». */
function interview(s: Setup, round: number, ids = ['a', 'b', 'c']) {
  const words = (id: string, from: number) =>
    Array.from({ length: 5 }, (_, index) => `${id}${String(from + index)}`).join(' ');
  for (const id of ids) {
    s.game.input(id, { type: 'answer', round, questionIndex: 0, text: words(id, 1) });
    s.game.input(id, { type: 'answer', round, questionIndex: 1, text: words(id, 6) });
  }
}

/** The first two words of the player's hand. */
function twoWords(s: Setup, id: string): NewsTile[] {
  const view = s.view(id);
  if (view?.phase !== 'layout') throw new Error(`${id} is not laying out`);
  return view.hand.slice(0, 2).map((word) => ({ kind: 'hand', wordId: word.id }));
}

function layout(s: Setup, round: number, ids = ['a', 'b', 'c']) {
  for (const id of ids) s.game.input(id, { type: 'submit', round, tiles: twoWords(s, id) });
}

/** Through printing and the press to the vote. */
function readPress(s: Setup, headlines: number) {
  vi.advanceTimersByTime(PHASE_MS.printing + headlines * PHASE_MS.press);
}

/** The id of the headline the player sees under this number on the screen. */
function headlineNumber(s: Setup, number: number): string {
  const screen = s.screen();
  if (screen?.phase !== 'vote') throw new Error('not voting');
  return screen.headlines[number - 1]?.id ?? '';
}

function authorOf(s: Setup, headlineId: string, voter: string): boolean {
  const view = s.view(voter);
  return view?.phase === 'vote' && !view.options.some((option) => option.id === headlineId);
}

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

describe('NewsGame', () => {
  it('plays two rounds from the intro to the front page', () => {
    const s = setup();
    s.game.start();
    expect(s.screen()?.phase).toBe('intro');
    vi.advanceTimersByTime(PHASE_MS.intro);

    expect(s.screen()).toMatchObject({ phase: 'interview', round: 0, rounds: 2 });
    const questions = s.view('a');
    expect(questions).toMatchObject({ phase: 'interview', canPlay: true, answers: [null, null] });
    // {player} becomes another player's name, never the player's own.
    if (questions?.phase === 'interview') {
      expect(questions.questions.join(' ')).not.toContain('{player}');
      expect(questions.questions.join(' ')).not.toContain('Аня');
    }
    interview(s, 0);
    // Everyone answered: the layout starts before the deadline.
    expect(s.screen()).toMatchObject({
      phase: 'layout',
      section: 'НАУКА',
      leadIn: 'Учёные доказали, что',
      final: false,
    });
    const hand = s.view('a');
    expect(hand?.phase === 'layout' && hand.hand.length).toBe(12);

    layout(s, 0);
    expect(s.screen()).toMatchObject({ phase: 'printing' });
    vi.advanceTimersByTime(PHASE_MS.printing);
    const press = s.screen();
    expect(press).toMatchObject({ phase: 'press', index: 0, total: 3 });
    // Nobody can tell the sources before the vote.
    if (press?.phase === 'press') {
      expect(press.headline.words.every((word) => word.sourceId === null)).toBe(true);
    }
    expect(s.view('a')).toMatchObject({ phase: 'watch' });
    vi.advanceTimersByTime(3 * PHASE_MS.press);

    expect(s.screen()).toMatchObject({ phase: 'vote', voted: [] });
    const options = s.view('a');
    expect(options?.phase === 'vote' && options.options).toHaveLength(2);
    // Everyone votes for headline 1, except its author, who votes for headline 2.
    const first = headlineNumber(s, 1);
    const second = headlineNumber(s, 2);
    for (const id of ['a', 'b', 'c']) {
      s.game.input(id, {
        type: 'vote',
        round: 0,
        headlineId: authorOf(s, first, id) ? second : first,
      });
    }
    const result = s.screen();
    expect(result).toMatchObject({ phase: 'result' });
    if (result?.phase !== 'result') return;
    expect(result.headlines[0]).toMatchObject({ id: first, mainStory: true });
    expect(result.headlines[0]?.voterIds).toHaveLength(2);
    expect(result.headlines[0]?.points).toBe(2 * AUTHOR_POINTS + MAIN_STORY_BONUS);
    expect(result.headlines[0]?.words.some((word) => word.sourceId !== null)).toBe(true);

    vi.advanceTimersByTime(PHASE_MS.result);
    expect(s.screen()).toMatchObject({ phase: 'standings', round: 0 });
    vi.advanceTimersByTime(PHASE_MS.standings);

    // The final round: a fixed section and a bigger hand with archive words.
    expect(s.screen()).toMatchObject({ phase: 'interview', round: 1 });
    interview(s, 1);
    expect(s.screen()).toMatchObject({ phase: 'layout', ...FINAL_SECTION, final: true });
    const finalHand = s.view('b');
    expect(finalHand?.phase === 'layout' && finalHand.hand.length).toBe(16);
    layout(s, 1);
    readPress(s, 3);
    for (const id of ['a', 'b', 'c']) {
      s.game.input(id, {
        type: 'vote',
        round: 1,
        headlineId: authorOf(s, headlineNumber(s, 1), id)
          ? headlineNumber(s, 2)
          : headlineNumber(s, 1),
      });
    }
    vi.advanceTimersByTime(PHASE_MS.result);

    const final = s.screen();
    expect(final?.phase).toBe('final');
    if (final?.phase !== 'final') return;
    expect(final.stories.map((story) => story.round)).toEqual([1, 0]);
    expect(final.editorIds).toHaveLength(1);
    expect(s.finished()?.standings).toHaveLength(3);
    expect(s.view('a')).toMatchObject({ phase: 'final', playerCount: 3 });
  });

  it('sends typed answers and valid drafts when time runs out', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    s.game.input('a', { type: 'answer-draft', round: 0, questionIndex: 0, text: 'синий кит' });
    expect(s.view('a')).toMatchObject({ phase: 'interview', draft: 'синий кит' });
    vi.advanceTimersByTime(config.interviewMs);

    expect(s.screen()?.phase).toBe('layout');
    // Only Аня wrote something: the others' hands hold her words.
    const borya = s.view('b');
    const words = borya?.phase === 'layout' ? borya.hand.map((word) => word.text) : [];
    expect(words).toEqual(expect.arrayContaining(['синий', 'кит']));

    s.game.input('a', { type: 'draft', round: 0, tiles: twoWords(s, 'a') });
    // A single tile is a draft, but not a headline.
    s.game.input('b', { type: 'draft', round: 0, tiles: twoWords(s, 'b').slice(0, 1) });
    vi.advanceTimersByTime(config.layoutMs);
    expect(s.screen()).toMatchObject({ phase: 'printing' });
    vi.advanceTimersByTime(PHASE_MS.printing);
    expect(s.screen()).toMatchObject({ phase: 'press', total: 1 });
  });

  it('rejects own votes, second votes, foreign words and inputs of another round', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    s.game.input('a', { type: 'answer', round: 1, questionIndex: 0, text: 'не тот раунд' });
    expect(s.view('a')).toMatchObject({ answers: [null, null] });
    interview(s, 0);

    s.game.input('a', { type: 'submit', round: 0, tiles: [{ kind: 'hand', wordId: 'w99' }] });
    expect(s.screen()).toMatchObject({ phase: 'layout', submitted: [] });
    layout(s, 0);
    readPress(s, 3);

    const own = ['h0-0', 'h0-1', 'h0-2'].find((id) => authorOf(s, id, 'a')) ?? '';
    s.game.input('a', { type: 'vote', round: 0, headlineId: own });
    expect(s.screen()).toMatchObject({ phase: 'vote', voted: [] });
    const other = ['h0-0', 'h0-1', 'h0-2'].find((id) => id !== own) ?? '';
    s.game.input('a', { type: 'vote', round: 0, headlineId: other });
    s.game.input('a', { type: 'vote', round: 0, headlineId: own });
    expect(s.view('a')).toMatchObject({ phase: 'vote', votedId: other });
  });

  it('pays sources whose words were in a voted headline', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    interview(s, 0);
    layout(s, 0);
    readPress(s, 3);
    const first = headlineNumber(s, 1);
    const voters = ['a', 'b', 'c'].filter((id) => !authorOf(s, first, id));
    for (const id of voters) s.game.input(id, { type: 'vote', round: 0, headlineId: first });
    vi.advanceTimersByTime(PHASE_MS.vote);

    const result = s.screen();
    if (result?.phase !== 'result') throw new Error('no result');
    const headline = result.headlines.find((candidate) => candidate.id === first);
    const sources = new Set(
      headline?.words.map((word) => word.sourceId).filter((id) => id !== null),
    );
    for (const sourceId of sources) {
      const view = s.view(sourceId);
      expect(view?.phase === 'result' && view.sourcePoints).toBe(voters.length * SOURCE_POINTS);
    }
  });

  it('lets a late joiner play from the next round with the lowest score', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    s.game.setPlayers([...trio(), player('d', 'Гена')]);
    expect(s.view('d')).toMatchObject({ phase: 'interview', canPlay: false, questions: [] });
    // Гена is not waited for: the three answers end the interview.
    interview(s, 0);
    expect(s.screen()?.phase).toBe('layout');
    expect(s.view('d')).toMatchObject({ phase: 'layout', canPlay: false, hand: [] });
  });

  it('waits a little for a player who dropped out, then goes on without them', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    interview(s, 0, ['a', 'b']);
    expect(s.screen()?.phase).toBe('interview');
    s.game.setPlayers([player('a', 'Аня'), player('b', 'Боря'), player('c', 'Вера', false)]);
    expect(s.screen()?.phase).toBe('interview');
    vi.advanceTimersByTime(PHASE_MS.awayGrace);
    expect(s.screen()?.phase).toBe('layout');
  });

  it('keeps the phase going for a player who comes back in time', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    interview(s, 0, ['a', 'b']);
    s.game.setPlayers([player('a', 'Аня'), player('b', 'Боря'), player('c', 'Вера', false)]);
    vi.advanceTimersByTime(PHASE_MS.awayGrace / 2);
    s.game.setPlayers([player('a', 'Аня'), player('b', 'Боря'), player('c', 'Вера')]);
    vi.advanceTimersByTime(PHASE_MS.awayGrace);
    expect(s.screen()?.phase).toBe('interview');
  });

  it('skips press and vote when nobody printed a headline', () => {
    const s = setup();
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro + config.interviewMs + config.layoutMs);
    expect(s.screen()).toMatchObject({ phase: 'standings', round: 0 });
  });
});

describe('NewsGame speech', () => {
  /** Speech the test resolves by hand, in the order of the requests. */
  function voice() {
    const requests: { text: string; resolve: (speech: Speech | null) => void }[] = [];
    const speak: Speak = (text) =>
      new Promise((resolve) => {
        requests.push({ text, resolve });
      });
    return { requests, speak };
  }

  /** From the intro to the printing of the first round. */
  function toPrinting(s: Setup) {
    s.game.start();
    vi.advanceTimersByTime(PHASE_MS.intro);
    interview(s, 0);
    layout(s, 0);
    expect(s.screen()).toMatchObject({ phase: 'printing' });
  }

  const pressed = (s: Setup) => {
    const screen = s.screen();
    return screen?.phase === 'press' ? screen : null;
  };

  it('reads every headline aloud and gives it the time of its speech', async () => {
    const tts = voice();
    const s = setup(trio(), { speak: tts.speak });
    toPrinting(s);
    expect(tts.requests.map((request) => request.text)).toHaveLength(3);
    expect(tts.requests[0]?.text).toMatch(/^Учёные доказали, что \S+ \S+$/);

    tts.requests.forEach((request, index) =>
      request.resolve({ url: `/media/tts/${String(index)}.mp3`, durationMs: 6000 }),
    );
    await vi.advanceTimersByTimeAsync(0);
    // Everything is ready early: the press starts once the printing has been seen.
    expect(s.screen()?.phase).toBe('printing');
    await vi.advanceTimersByTimeAsync(PHASE_MS.printingMin);
    const first = pressed(s);
    expect(first?.speech?.durationMs).toBe(6000);

    await vi.advanceTimersByTimeAsync(6000 + PHASE_MS.pressAfterSpeech - 1);
    expect(pressed(s)?.index).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(pressed(s)?.index).toBe(1);
  });

  it('keeps short speech on the screen for a minimum time', async () => {
    const tts = voice();
    const s = setup(trio(), { speak: tts.speak });
    toPrinting(s);
    for (const request of tts.requests) request.resolve({ url: '/media/x.mp3', durationMs: 500 });
    await vi.advanceTimersByTimeAsync(PHASE_MS.printingMin);
    expect(pressed(s)?.index).toBe(0);
    await vi.advanceTimersByTimeAsync(PHASE_MS.pressMin - 1);
    expect(pressed(s)?.index).toBe(0);
  });

  it('does not wait long for slow speech and shows late headlines silently', async () => {
    const tts = voice();
    const s = setup(trio(), { speak: tts.speak });
    toPrinting(s);
    await vi.advanceTimersByTimeAsync(PHASE_MS.printing);
    expect(pressed(s)).toMatchObject({ index: 0, speech: null });
    // The second headline's speech arrives in time for its turn, the first one's never.
    tts.requests[1]?.resolve({ url: '/media/b.mp3', durationMs: 5000 });
    await vi.advanceTimersByTimeAsync(PHASE_MS.press);
    expect(pressed(s)).toMatchObject({ index: 1, speech: { url: '/media/b.mp3' } });
  });

  it('asks for no speech with the voice setting off', () => {
    const tts = voice();
    const s = setup(trio(), { speak: tts.speak, voice: false });
    toPrinting(s);
    expect(tts.requests).toHaveLength(0);
  });

  it('stays stopped when speech arrives after the game was stopped', async () => {
    const tts = voice();
    const s = setup(trio(), { speak: tts.speak });
    toPrinting(s);
    s.game.stop();
    for (const request of tts.requests) request.resolve({ url: '/media/x.mp3', durationMs: 1000 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.screen()?.phase).toBe('printing');
  });
});
