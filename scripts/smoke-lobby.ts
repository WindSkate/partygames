/**
 * Smoke test of the lobby and quiz flow over real sockets: screen, two players,
 * rename, settings, start, answers, reconnect, reveal, late join, back to lobby,
 * captain transfer, kick and leave.
 * The full game to the final results is covered by the Playwright test (npm run e2e).
 *
 * Needs core and game-quiz running (`npm run dev`). Usage:
 *   npm run smoke                      # against http://localhost:3000
 *   npm run smoke -- http://host:port  # against another core or Caddy
 */
import { io, type Socket } from 'socket.io-client';

const baseUrl = process.argv[2] ?? 'http://localhost:3000';

type AnyResult = { ok: boolean; error?: string; [key: string]: unknown };
type View = {
  phase?: string;
  index?: number;
  answered?: string[];
  correctIndex?: number;
  answeredIndex?: number | null;
  score?: number;
} | null;
type Room = {
  code: string;
  settings: Record<string, unknown>;
  status: string;
  captainId: string | null;
  players: { id: string; name: string; connected: boolean }[];
};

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

const tv = await connect();
const screen = watch(tv);
const created = await ask(tv, 'screen:create', { gameId: 'quiz' });
const createdRoom = created.room as Room;
check(created.ok && /^[A-Z]{4}$/.test(createdRoom.code), 'screen creates a room');
const code = createdRoom.code;
const hostToken = created.hostToken as string;
check(
  (await ask(tv, 'screen:create', { gameId: 'nope' })).error === 'GAME_NOT_AVAILABLE',
  'unknown game is rejected',
);

const phoneA = await connect();
const viewA = watch(phoneA);
const phoneB = await connect();
const anna = await ask(phoneA, 'player:join', { code: code.toLowerCase(), name: 'Аня' });
check(
  anna.ok && (anna.room as Room).captainId === anna.playerId,
  'first player joins and becomes captain',
);
check(
  (await ask(phoneB, 'player:join', { code, name: 'аня' })).error === 'NAME_TAKEN',
  'duplicate name is rejected',
);
const borya = await ask(phoneB, 'player:join', { code, name: 'Боря' });
check(borya.ok, 'second player joins');
check(
  (await ask(phoneB, 'player:join', { code: 'ZZZZ', name: 'X' })).error === 'ROOM_NOT_FOUND',
  'unknown room is rejected',
);
await wait(100);
check(screen.room?.players.length === 2, 'screen sees both players');
check(
  !JSON.stringify(screen.room).includes(anna.token as string),
  'session tokens are not broadcast',
);

check(
  (await ask(phoneB, 'player:rename', { name: 'АНЯ' })).error === 'NAME_TAKEN',
  'rename to a taken name is rejected',
);
check((await ask(phoneB, 'player:rename', { name: 'Борис' })).ok, 'player renames');
await wait(100);
check(
  screen.room?.players.find((p) => p.id === borya.playerId)?.name === 'Борис',
  'screen sees the new name',
);

check((await ask(phoneB, 'room:start', {})).error === 'NOT_ALLOWED', 'non-captain cannot start');
check(
  (
    await ask(phoneB, 'game:input', {
      payload: { type: 'answer', questionIndex: 0, optionIndex: 0 },
    })
  ).error === 'WRONG_STATE',
  'input before start is rejected',
);
const time = await ask(phoneA, 'clock:sync', {});
check(
  time.ok && Math.abs((time.now as number) - Date.now()) < 5000,
  'clock sync returns server time',
);
check(
  (await ask(phoneB, 'room:updateSettings', { settings: { questionCount: '5' } })).error ===
    'NOT_ALLOWED',
  'non-captain cannot change settings',
);
check(
  (await ask(phoneA, 'room:updateSettings', { settings: { questionDuration: 12 } })).error ===
    'INVALID_REQUEST',
  'off-step setting value is rejected',
);
check(
  (
    await ask(phoneA, 'room:updateSettings', {
      settings: { questionCount: '5', questionDuration: 10 },
    })
  ).ok,
  'captain changes settings',
);
await wait(100);
check(
  screen.room?.settings.questionCount === '5' && screen.room.settings.questionDuration === 10,
  'screen sees the new settings',
);

check((await ask(phoneA, 'room:start', {})).ok, 'captain starts the game');
await wait(200);
check(
  screen.room?.status === 'playing' && screen.view?.phase === 'intro',
  'screen receives the quiz intro',
);
// The intro lasts 3 s before the first question.
await wait(3300);
check(screen.view?.phase === 'question' && screen.view.index === 0, 'first question is shown');
check(
  (await ask(phoneB, 'player:rename', { name: 'Боб' })).error === 'WRONG_STATE',
  'rename is rejected during a game',
);

phoneB.disconnect();
await wait(200);
check(
  screen.room?.players.find((p) => p.id === borya.playerId)?.connected === false,
  'disconnect marks the player offline',
);
const phoneB2 = await connect();
const resumed = watch(phoneB2);
const resume = await ask(phoneB2, 'player:resume', { code, token: borya.token as string });
await wait(100);
check(
  resume.ok && resume.playerId === borya.playerId && resumed.view?.phase === 'question',
  'player resumes the seat with the current question',
);
check(
  screen.room?.players.find((p) => p.id === borya.playerId)?.connected === true,
  'resume marks the player online',
);

const answer = (optionIndex: number) => ({
  payload: { type: 'answer', questionIndex: 0, optionIndex },
});
await ask(phoneB2, 'game:input', {
  payload: { type: 'pick', questionIndex: 0, optionIndex: 2 },
});
await wait(100);
check(screen.view?.answered?.length === 0, 'an unconfirmed pick is not shown as an answer');
await ask(phoneA, 'game:input', answer(0));
await wait(100);
check(screen.view?.answered?.length === 1, 'screen sees one answer');
await ask(phoneA, 'game:input', answer(1));
await wait(100);
check(screen.view?.answered?.length === 1, 'a second answer from the same player is ignored');
await ask(phoneB2, 'game:input', answer(1));
await wait(200);
check(
  screen.view?.phase === 'reveal' && typeof screen.view.correctIndex === 'number',
  'everyone answered, so the answer is revealed early',
);
check(
  resumed.view?.phase === 'reveal' && resumed.view.answeredIndex === 1,
  'the player sees their own answer in the reveal',
);

const phoneC = await connect();
const viewC = watch(phoneC);
const vera = await ask(phoneC, 'player:join', { code, name: 'Вера' });
check(vera.ok, 'a player joins mid-game');
await wait(200);
const veraScore = viewC.view?.score;
check(
  viewC.view?.phase === 'reveal' &&
    veraScore === Math.min(viewA.view?.score ?? NaN, resumed.view?.score ?? NaN),
  'the late joiner starts with the lowest score',
);
await ask(phoneC, 'player:leave', {});
await wait(100);
const veraBack = await ask(phoneC, 'player:join', {
  code,
  name: 'Вера',
  rejoinToken: vera.token as string,
});
await wait(200);
check(
  veraBack.ok && veraBack.playerId === vera.playerId,
  'a player who left comes back under their old id with the token of their seat',
);
check(viewC.view?.score === veraScore, 'the returning player keeps their score');
await ask(phoneC, 'player:leave', {});

const tv2 = await connect();
const screen2 = watch(tv2);
check(
  (await ask(tv2, 'screen:attach', { code, hostToken: 'wrong' })).error === 'SESSION_NOT_FOUND',
  'wrong host token is rejected',
);
check((await ask(tv2, 'screen:attach', { code, hostToken })).ok, 'screen re-attaches after reload');
await wait(100);
check(screen2.view?.phase === 'reveal', 're-attached screen gets the current view');

check((await ask(tv2, 'room:backToLobby', {})).ok, 'screen returns the room to the lobby');
await wait(100);
check(
  screen.room?.status === 'lobby' && screen.view === null,
  'game views are cleared in the lobby',
);

check(
  (await ask(phoneA, 'room:transferCaptain', { playerId: borya.playerId as string })).ok,
  'captain transfers the role',
);
await ask(phoneB2, 'player:leave', {});
await wait(100);
check(
  screen.room?.players.length === 1 && screen.room.captainId === anna.playerId,
  'when the captain leaves, the role passes on',
);

const phoneD = await connect();
const gleb = await ask(phoneD, 'player:join', { code, name: 'Глеб' });
const kickedOnPhone = new Promise<boolean>((resolve) => {
  phoneD.once('room:kicked', (payload: { code: string }) => resolve(payload.code === code));
  setTimeout(() => resolve(false), 2000);
});
check(
  (await ask(tv2, 'room:kick', { playerId: gleb.playerId as string })).error === 'NOT_ALLOWED',
  'the screen cannot remove players',
);
check(
  (await ask(phoneA, 'room:kick', { playerId: gleb.playerId as string })).ok,
  'the captain removes a player',
);
check(await kickedOnPhone, 'the removed player is told so');
await wait(100);
check(
  screen.room?.players.length === 1 &&
    (await ask(phoneD, 'player:resume', { code, token: gleb.token as string })).error ===
      'SESSION_NOT_FOUND',
  'the removed player is gone and cannot resume their seat',
);

const closedOnPhone = new Promise<boolean>((resolve) => {
  phoneA.once('room:closed', (payload: { code: string }) => resolve(payload.code === code));
  setTimeout(() => resolve(false), 2000);
});
check(
  (await ask(phoneA, 'room:close', {})).error === 'NOT_ALLOWED',
  'a player cannot close the room',
);
check((await ask(tv2, 'room:close', {})).ok, 'screen closes the room');
check(await closedOnPhone, 'players are told the room is closed');
check(
  (await ask(phoneA, 'player:resume', { code, token: anna.token as string })).error ===
    'ROOM_NOT_FOUND',
  'a closed room cannot be resumed',
);

console.log('All smoke checks passed');
for (const socket of sockets) socket.close();
