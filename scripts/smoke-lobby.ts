/**
 * End-to-end smoke test of the lobby flow over real sockets: screen, two players,
 * game start, input, reconnect, finish, back to lobby, captain transfer and leave.
 *
 * Needs core and game-quiz running (`npm run dev`). Usage:
 *   npm run smoke                      # against http://localhost:3000
 *   npm run smoke -- http://host:port  # against another core or Caddy
 */
import { io, type Socket } from 'socket.io-client';

const baseUrl = process.argv[2] ?? 'http://localhost:3000';

type AnyResult = { ok: boolean; error?: string; [key: string]: unknown };
type View = { kind?: string; winnerId?: string | null } | null;
type Room = {
  code: string;
  status: string;
  captainId: string | null;
  players: { id: string; connected: boolean }[];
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

check((await ask(phoneB, 'room:start', {})).error === 'NOT_ALLOWED', 'non-captain cannot start');
check(
  (await ask(phoneB, 'game:input', { payload: { type: 'tap' } })).error === 'WRONG_STATE',
  'input before start is rejected',
);
check((await ask(phoneA, 'room:start', {})).ok, 'captain starts the game');
await wait(200);
check(
  screen.room?.status === 'playing' && screen.view?.kind === 'tap-race',
  'screen receives game state and view',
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
  resume.ok && resume.playerId === borya.playerId && resumed.view?.kind === 'tap-race',
  'player resumes the seat with the current view',
);
check(
  screen.room?.players.find((p) => p.id === borya.playerId)?.connected === true,
  'resume marks the player online',
);

for (let tap = 0; tap < 20; tap++) await ask(phoneA, 'game:input', { payload: { type: 'tap' } });
await wait(300);
check(
  screen.room?.status === 'finished' && screen.view?.winnerId === anna.playerId,
  'game finishes with a winner',
);

const tv2 = await connect();
const screen2 = watch(tv2);
check(
  (await ask(tv2, 'screen:attach', { code, hostToken: 'wrong' })).error === 'SESSION_NOT_FOUND',
  'wrong host token is rejected',
);
check((await ask(tv2, 'screen:attach', { code, hostToken })).ok, 'screen re-attaches after reload');
await wait(100);
check(screen2.view?.winnerId === anna.playerId, 're-attached screen gets the last view');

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

console.log('All smoke checks passed');
for (const socket of sockets) socket.close();
