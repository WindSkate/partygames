/**
 * Smoke test of Potato News over real sockets: three players, settings, the
 * interview with a draft that survives a reconnect, dealing, layout, the
 * press, voting rules, the round result and back to the lobby.
 * The full game to the front page is covered by the Playwright test (npm run e2e).
 *
 * Needs core and game-potato-news running (`npm run dev`). Usage:
 *   npm run smoke:news                      # against http://localhost:3000
 *   npm run smoke:news -- http://host:port  # against another core or Caddy
 */
import { io, type Socket } from 'socket.io-client';

const baseUrl = process.argv[2] ?? 'http://localhost:3000';

type AnyResult = { ok: boolean; error?: string; [key: string]: unknown };
type Word = { text: string; sourceId: string | null };
type Headline = { id: string; words: Word[] };
type View = {
  phase?: string;
  step?: string;
  captain?: boolean;
  round?: number;
  questions?: string[];
  answers?: (string | null)[];
  draft?: string;
  hand?: { id: string; text: string; sourceId?: unknown }[];
  tiles?: unknown[];
  submitted?: string[] | boolean;
  headline?: Headline;
  headlines?: (Headline & { authorId?: string; voterIds?: string[] })[];
  options?: Headline[];
  voted?: string[];
  votedId?: string | null;
} | null;
type Room = { code: string; status: string; players: { id: string }[] };

const sockets: Socket[] = [];

function connect(): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(baseUrl, { path: '/ws', transports: ['websocket'] });
    sockets.push(socket);
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}

async function ask(socket: Socket, event: string, payload: object): Promise<AnyResult> {
  return (await socket.timeout(3000).emitWithAck(event, payload)) as AnyResult;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function check(condition: unknown, message: string): void {
  if (!condition) {
    console.error(`FAIL ${message}`);
    process.exit(1);
  }
  console.log(`ok   ${message}`);
}

function watch(socket: Socket): { room: Room | null; view: View } {
  const state: { room: Room | null; view: View } = { room: null, view: null };
  socket.on('room:state', (room: Room) => (state.room = room));
  socket.on('game:view', (view: View) => (state.view = view));
  return state;
}

/** Waits until the view reaches a phase, up to `ms`. */
async function until(state: { view: View }, phase: string, ms = 30_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (state.view?.phase === phase) {
      // Player views of the same step follow the screen's view.
      await wait(200);
      return true;
    }
    await wait(100);
  }
  return false;
}

const input = (socket: Socket, payload: object) => ask(socket, 'game:input', { payload });

const tv = await connect();
const screen = watch(tv);
const created = await ask(tv, 'screen:create', { gameId: 'potato-news' });
check(created.ok, 'screen creates a Potato News room');
const code = (created.room as Room).code;
const hostToken = created.hostToken as string;

const names = ['Аня', 'Боря', 'Вера'];
const phones: Socket[] = [];
const views: { view: View }[] = [];
const seats: AnyResult[] = [];
for (const name of names.slice(0, 2)) {
  const phone = await connect();
  views.push(watch(phone));
  seats.push(await ask(phone, 'player:join', { code, name }));
  phones.push(phone);
}
check(
  (await ask(phones[0] as Socket, 'room:start', {})).error === 'NOT_ENOUGH_PLAYERS',
  'two players are not enough',
);
{
  const phone = await connect();
  views.push(watch(phone));
  seats.push(await ask(phone, 'player:join', { code, name: names[2] }));
  phones.push(phone);
}
const [anna, borya, vera] = phones as [Socket, Socket, Socket];
check(
  seats.every((seat) => seat.ok),
  'three players join',
);

check(
  (
    await ask(anna, 'room:updateSettings', {
      settings: { rounds: 2, interviewDuration: 30, layoutDuration: 60 },
    })
  ).ok,
  'captain sets two rounds and short timers',
);
check((await ask(anna, 'room:start', {})).ok, 'captain starts the game');
await wait(300);
// The tutorial is on by default; its welcome takes the place of the intro.
check(
  screen.view?.phase === 'tutorial' && screen.view.step === 'welcome',
  'screen opens with the tutorial welcome',
);
check(
  views[0]?.view?.captain === true && views[1]?.view?.captain === false,
  'only the captain can move the tutorial on',
);
await input(borya, { type: 'tutorial', action: 'next' });
await wait(200);
check(screen.view?.step === 'welcome', 'a player who is not the captain cannot move it on');
await input(anna, { type: 'tutorial', action: 'next' });
await wait(200);
check(screen.view?.step === 'interview', 'the captain moves on to the next step');
await input(anna, { type: 'tutorial', action: 'skip' });

check(await until(screen, 'interview', 3000), 'the captain skips the rest of the tutorial');
const annaView = views[0] as { view: View };
check(
  annaView.view?.questions?.length === 2 && !annaView.view.questions.join('').includes('{player}'),
  'each player gets two questions with names filled in',
);

await input(anna, { type: 'answer-draft', round: 0, questionIndex: 0, text: 'синий кит' });
await wait(200);
anna.disconnect();
await wait(200);
const anna2 = await connect();
const annaBack = watch(anna2);
await ask(anna2, 'player:resume', { code, token: seats[0]?.token as string });
await wait(300);
check(annaBack.view?.draft === 'синий кит', 'a typed answer comes back after a reconnect');

const answers: Record<string, [string, string]> = {
  Аня: ['синий кит съел маршрутку', 'боюсь пауков'],
  Боря: ['бабушка танцует танго', 'огромный пельмень'],
  Вера: ['кот играет на балалайке', 'депутат украл луну'],
};
const players: [Socket, string][] = [
  [anna2, 'Аня'],
  [borya, 'Боря'],
  [vera, 'Вера'],
];
for (const [socket, name] of players) {
  const [first, second] = answers[name] ?? ['', ''];
  await input(socket, { type: 'answer', round: 0, questionIndex: 0, text: first });
  await input(socket, { type: 'answer', round: 0, questionIndex: 1, text: second });
}
check(await until(screen, 'layout', 3000), 'everyone answered: the layout starts early');
await wait(200);

const handViews = [annaBack, views[1], views[2]] as { view: View }[];
const hand = (index: number) => handViews[index]?.view?.hand ?? [];
check(
  hand(0).length === 12 && hand(0).every((word) => !('sourceId' in word)),
  'hands hold 12 words and do not show their writers',
);
const annaOwn = ['синий', 'кит', 'съел', 'маршрутку', 'боюсь', 'пауков'];
check(
  hand(0).every((word) => !annaOwn.includes(word.text)),
  'a hand never holds its owner’s own words',
);

await input(anna2, { type: 'submit', round: 0, tiles: [{ kind: 'hand', wordId: 'w99' }] });
await wait(200);
check(
  Array.isArray(screen.view?.submitted) && screen.view.submitted.length === 0,
  'a headline with a foreign word is not accepted',
);
for (const [index, [socket]] of players.entries()) {
  const tiles = [
    { kind: 'hand', wordId: hand(index)[0]?.id },
    { kind: 'glue', text: 'вдруг' },
    { kind: 'hand', wordId: hand(index)[1]?.id },
    { kind: 'punct', text: '!' },
  ];
  await input(socket, { type: 'submit', round: 0, tiles });
}
check(await until(screen, 'printing', 3000), 'everyone submitted: the paper goes to print');
check(await until(screen, 'press', 5000), 'the press reads the headlines');
check(
  screen.view?.headline?.words.every((word) => word.sourceId === null),
  'the press does not reveal whose words they are',
);

check(await until(screen, 'vote', 20_000), 'the vote starts after the press');
await wait(200);
const options = annaBack.view?.options ?? [];
const all = screen.view?.headlines?.map((headline) => headline.id) ?? [];
const own = all.find((id) => !options.some((option) => option.id === id));
check(options.length === 2 && own !== undefined, 'a player votes among the other two headlines');
await input(anna2, { type: 'vote', round: 0, headlineId: own as string });
await wait(200);
check(screen.view?.voted?.length === 0, 'a vote for one’s own headline is ignored');
for (const [index, [socket]] of players.entries()) {
  const choice = handViews[index]?.view?.options?.[0]?.id ?? '';
  await input(socket, { type: 'vote', round: 0, headlineId: choice });
}
check(await until(screen, 'result', 3000), 'everyone voted: the result is shown early');
check(
  screen.view?.headlines?.some((headline) =>
    headline.words.some((word) => word.sourceId !== null),
  ) && screen.view.headlines.every((headline) => typeof headline.authorId === 'string'),
  'the result reveals authors and sources',
);

const tv2 = await connect();
const screen2 = watch(tv2);
check((await ask(tv2, 'screen:attach', { code, hostToken })).ok, 'screen re-attaches');
await wait(200);
check(screen2.view?.phase === 'result', 're-attached screen gets the current view');

check((await ask(tv2, 'room:backToLobby', {})).ok, 'screen returns the room to the lobby');
await wait(200);
check(screen.room?.status === 'lobby', 'the room is back in the lobby');
check((await ask(tv2, 'room:close', {})).ok, 'screen closes the room');

console.log('All Potato News smoke checks passed');
for (const socket of sockets) socket.close();
