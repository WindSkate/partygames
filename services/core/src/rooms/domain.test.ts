import { describe, expect, it } from 'vitest';
import type { GameManifest, GameSetting } from '@freepotato/protocol';
import {
  assertCanClose,
  backToLobby,
  createRoom,
  DomainError,
  findPlayerByToken,
  finishGame,
  ABSENT_REMOVE_MS,
  CAPTAIN_HANDOVER_MS,
  joinRoom,
  kickPlayer,
  leaveRoom,
  nextSweepAt,
  returnAbsent,
  sweepAbsent,
  renamePlayer,
  setConnected,
  startGame as startGameWithDefs,
  toRoomView,
  transferCaptain,
  updateSettings,
  type Actor,
  type Room,
} from './domain.ts';

const settings: GameSetting[] = [
  {
    type: 'select',
    id: 'pack',
    label: 'Pack',
    options: [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ],
    default: 'a',
  },
  { type: 'number', id: 'duration', label: 'Duration', min: 10, max: 60, step: 5, default: 30 },
  { type: 'toggle', id: 'bonus', label: 'Bonus', default: true },
];

const game: GameManifest = {
  id: 'quiz',
  title: 'Квиз',
  description: 'test',
  minPlayers: 2,
  maxPlayers: 3,
  version: '0',
  settings,
};

function startGame(current: Room, actor: Actor): Room {
  return startGameWithDefs(current, actor, settings, 100);
}

function room(): Room {
  return createRoom({ code: 'ABCD', game, hostToken: 'host', now: 0 });
}

function withPlayers(...names: string[]): Room {
  return names.reduce(
    (current, name, index) =>
      joinRoom(current, { name, playerId: `p${index}`, token: `t${index}`, now: index }),
    room(),
  );
}

function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return undefined;
}

describe('joinRoom', () => {
  it('makes the first player captain and assigns distinct colours', () => {
    const result = withPlayers('Аня', 'Боря');
    expect(result.captainId).toBe('p0');
    expect(result.players.map((p) => p.colorIndex)).toEqual([0, 1]);
  });

  it('rejects duplicate names case-insensitively', () => {
    const result = withPlayers('Аня');
    expect(
      errorCode(() => joinRoom(result, { name: ' аня ', playerId: 'x', token: 'x', now: 9 })),
    ).toBe('NAME_TAKEN');
  });

  it('rejects joining a full room', () => {
    const result = withPlayers('A', 'B', 'C');
    expect(
      errorCode(() => joinRoom(result, { name: 'D', playerId: 'x', token: 'x', now: 9 })),
    ).toBe('ROOM_FULL');
  });

  it('reuses the colour of a player who left', () => {
    const result = leaveRoom(withPlayers('A', 'B'), 'p0');
    const rejoined = joinRoom(result, { name: 'C', playerId: 'p9', token: 't9', now: 9 });
    expect(rejoined.players.find((p) => p.id === 'p9')?.colorIndex).toBe(0);
  });

  it('gives a player who left their id and colour back for their old token', () => {
    const left = leaveRoom(withPlayers('A', 'B'), 'p0');
    const params = { name: 'A2', playerId: 'p9', token: 't9', now: 9 };
    const rejoined = joinRoom(left, { ...params, rejoinToken: 't0' });
    expect(rejoined.players.find((p) => p.token === 't9')).toMatchObject({
      id: 'p0',
      name: 'A2',
      colorIndex: 0,
    });
    // The old token works once: leaving again records the new one instead.
    expect(rejoined.departed).toEqual([]);
    const stranger = joinRoom(left, { ...params, rejoinToken: 'nope' });
    expect(stranger.players.find((p) => p.token === 't9')?.id).toBe('p9');
  });

  it('gives a new colour to a returning player whose colour was taken meanwhile', () => {
    const left = leaveRoom(withPlayers('A', 'B'), 'p0');
    const taken = joinRoom(left, { name: 'C', playerId: 'p2', token: 't2', now: 5 });
    const rejoined = joinRoom(taken, {
      name: 'A',
      playerId: 'p9',
      token: 't9',
      now: 9,
      rejoinToken: 't0',
    });
    expect(rejoined.players.find((p) => p.id === 'p0')?.colorIndex).toBe(2);
  });
});

describe('sessions', () => {
  it('finds a player by token and tracks connection', () => {
    const result = withPlayers('A');
    expect(findPlayerByToken(result, 't0').id).toBe('p0');
    expect(errorCode(() => findPlayerByToken(result, 'nope'))).toBe('SESSION_NOT_FOUND');
    const offline = setConnected(result, 'p0', false, 50);
    expect(offline.players[0]).toMatchObject({ connected: false, offlineSince: 50 });
    // A second disconnect keeps the first moment; reconnecting clears it.
    expect(setConnected(offline, 'p0', false, 80).players[0]?.offlineSince).toBe(50);
    expect(setConnected(offline, 'p0', true, 90).players[0]).not.toHaveProperty('offlineSince');
  });

  it('never exposes tokens in the room view', () => {
    const view = toRoomView(withPlayers('A'));
    expect(JSON.stringify(view)).not.toContain('t0');
    expect(JSON.stringify(view)).not.toContain('host');
  });
});

describe('rename', () => {
  it('changes the name and keeps names unique', () => {
    const result = withPlayers('Аня', 'Боря');
    expect(renamePlayer(result, 'p0', '  Анна ').players[0]?.name).toBe('Анна');
    expect(errorCode(() => renamePlayer(result, 'p0', 'боря'))).toBe('NAME_TAKEN');
    expect(renamePlayer(result, 'p0', 'Аня')).toBe(result);
    expect(renamePlayer(result, 'p0', 'АНЯ').players[0]?.name).toBe('АНЯ');
    expect(errorCode(() => renamePlayer(result, 'nope', 'Вера'))).toBe('SESSION_NOT_FOUND');
  });

  it('is not allowed during a game but is after it', () => {
    const playing = startGame(withPlayers('Аня', 'Боря'), { role: 'screen' });
    expect(errorCode(() => renamePlayer(playing, 'p0', 'Анна'))).toBe('WRONG_STATE');
    const finished = finishGame(playing, {});
    expect(renamePlayer(finished, 'p0', 'Анна').players[0]?.name).toBe('Анна');
  });
});

describe('captain', () => {
  it('passes the captain role to the earliest remaining player on leave', () => {
    expect(leaveRoom(withPlayers('A', 'B', 'C'), 'p0').captainId).toBe('p1');
    expect(leaveRoom(withPlayers('A'), 'p0').captainId).toBeNull();
  });

  it('lets only the captain or the screen transfer the role', () => {
    const result = withPlayers('A', 'B');
    expect(transferCaptain(result, { role: 'player', playerId: 'p0' }, 'p1').captainId).toBe('p1');
    expect(transferCaptain(result, { role: 'screen' }, 'p1').captainId).toBe('p1');
    expect(errorCode(() => transferCaptain(result, { role: 'player', playerId: 'p1' }, 'p1'))).toBe(
      'NOT_ALLOWED',
    );
  });
});

describe('kick', () => {
  const captain: Actor = { role: 'player', playerId: 'p0' };

  it('lets only the captain remove another player, outside a game', () => {
    const result = withPlayers('A', 'B', 'C');
    const kicked = kickPlayer(result, captain, 'p1');
    expect(kicked.players.map((p) => p.id)).toEqual(['p0', 'p2']);
    expect(errorCode(() => kickPlayer(result, { role: 'screen' }, 'p1'))).toBe('NOT_ALLOWED');
    expect(errorCode(() => kickPlayer(result, { role: 'player', playerId: 'p1' }, 'p2'))).toBe(
      'NOT_ALLOWED',
    );
    expect(errorCode(() => kickPlayer(result, captain, 'p0'))).toBe('INVALID_REQUEST');
    expect(errorCode(() => kickPlayer(result, captain, 'nope'))).toBe('SESSION_NOT_FOUND');
    const playing = startGame(result, captain);
    expect(errorCode(() => kickPlayer(playing, captain, 'p1'))).toBe('WRONG_STATE');
    expect(kickPlayer(finishGame(playing, {}), captain, 'p1').players).toHaveLength(2);
  });

  it('forgets the token of a removed player', () => {
    const kicked = kickPlayer(withPlayers('A', 'B'), captain, 'p1');
    expect(kicked.departed?.some((entry) => entry.id === 'p1')).toBe(false);
    expect(errorCode(() => returnAbsent(kicked, 't1', 9))).toBe('SESSION_NOT_FOUND');
    const rejoined = joinRoom(kicked, {
      name: 'B',
      playerId: 'p9',
      token: 't9',
      now: 9,
      rejoinToken: 't1',
    });
    expect(rejoined.players.find((p) => p.token === 't9')?.id).toBe('p9');
  });
});

describe('players who are away', () => {
  const away = (current: Room, playerId: string, since: number) =>
    setConnected(current, playerId, false, since);

  it('removes players offline for three minutes, but not during a game', () => {
    const result = away(withPlayers('A', 'B', 'C'), 'p2', 1000);
    expect(sweepAbsent(result, 1000 + ABSENT_REMOVE_MS - 1)).toBe(result);
    const swept = sweepAbsent(result, 1000 + ABSENT_REMOVE_MS);
    expect(swept.players.map((p) => p.id)).toEqual(['p0', 'p1']);
    expect(swept.departed?.at(-1)).toMatchObject({ id: 'p2', absent: { name: 'C' } });
    const playing = away(startGame(withPlayers('A', 'B', 'C'), { role: 'screen' }), 'p2', 1000);
    expect(sweepAbsent(playing, 1000 + ABSENT_REMOVE_MS * 10)).toBe(playing);
    expect(nextSweepAt(playing)).toBeNull();
  });

  it('hands the captain role to an online player after thirty seconds', () => {
    const result = away(away(withPlayers('A', 'B', 'C'), 'p1', 0), 'p0', 1000);
    expect(nextSweepAt(result)).toBe(1000 + CAPTAIN_HANDOVER_MS);
    expect(sweepAbsent(result, 1000 + CAPTAIN_HANDOVER_MS - 1)).toBe(result);
    // p1 joined earlier than p2 but is offline too.
    expect(sweepAbsent(result, 1000 + CAPTAIN_HANDOVER_MS).captainId).toBe('p2');
    // With nobody online the captain keeps the role until they are removed.
    const alone = away(away(withPlayers('A', 'B'), 'p1', 0), 'p0', 1000);
    expect(sweepAbsent(alone, 1000 + CAPTAIN_HANDOVER_MS).captainId).toBe('p0');
    expect(nextSweepAt(alone)).toBe(ABSENT_REMOVE_MS);
  });

  it('prefers an online player when the captain leaves', () => {
    const result = away(withPlayers('A', 'B', 'C'), 'p1', 0);
    expect(leaveRoom(result, 'p0').captainId).toBe('p2');
  });

  it('seats a removed player again when their phone comes back', () => {
    const swept = sweepAbsent(away(withPlayers('A', 'B'), 'p1', 0), ABSENT_REMOVE_MS);
    const back = returnAbsent(swept, 't1', ABSENT_REMOVE_MS + 5);
    expect(back.players.find((p) => p.token === 't1')).toMatchObject({
      id: 'p1',
      name: 'B',
      colorIndex: 1,
    });
    expect(errorCode(() => returnAbsent(back, 't1', 9))).toBe('SESSION_NOT_FOUND');
    // Not when somebody took the name meanwhile, nor for a player who left on purpose.
    const taken = joinRoom(swept, { name: 'b', playerId: 'p9', token: 't9', now: 9 });
    expect(errorCode(() => returnAbsent(taken, 't1', 9))).toBe('SESSION_NOT_FOUND');
    expect(errorCode(() => returnAbsent(leaveRoom(withPlayers('A', 'B'), 'p1'), 't1', 9))).toBe(
      'SESSION_NOT_FOUND',
    );
  });
});

describe('game lifecycle', () => {
  it('requires enough players and the captain or screen to start', () => {
    expect(errorCode(() => startGame(withPlayers('A'), { role: 'screen' }))).toBe(
      'NOT_ENOUGH_PLAYERS',
    );
    const ready = withPlayers('A', 'B');
    expect(errorCode(() => startGame(ready, { role: 'player', playerId: 'p1' }))).toBe(
      'NOT_ALLOWED',
    );
    expect(startGame(ready, { role: 'player', playerId: 'p0' }).status).toBe('playing');
  });

  it('goes playing → finished → lobby', () => {
    const playing = startGame(withPlayers('A', 'B'), { role: 'screen' });
    expect(errorCode(() => startGame(playing, { role: 'screen' }))).toBe('WRONG_STATE');
    const finished = finishGame(playing, { winner: 'p0' });
    expect(finished.status).toBe('finished');
    expect(errorCode(() => finishGame(finished, null))).toBe('WRONG_STATE');
    const lobby = backToLobby(finished, { role: 'screen' });
    expect(lobby.status).toBe('lobby');
    expect(lobby.results).toBeNull();
  });
  it('lets only the screen close the room', () => {
    expect(() => assertCanClose({ role: 'screen' })).not.toThrow();
    // Even the captain cannot close the room from a phone.
    expect(errorCode(() => assertCanClose({ role: 'player', playerId: 'p0' }))).toBe('NOT_ALLOWED');
  });
});

describe('settings', () => {
  it('starts with defaults and accepts valid changes from the captain', () => {
    const result = withPlayers('A', 'B');
    expect(result.settings).toEqual({ pack: 'a', duration: 30, bonus: true });
    const changed = updateSettings(
      result,
      { role: 'player', playerId: 'p0' },
      { pack: 'b', duration: 15, bonus: false },
      settings,
    );
    expect(changed.settings).toEqual({ pack: 'b', duration: 15, bonus: false });
  });

  it('rejects unknown keys, invalid values and non-captains', () => {
    const result = withPlayers('A', 'B');
    const captain = { role: 'player', playerId: 'p0' } as const;
    for (const patch of [
      { nope: 1 },
      { pack: 'z' },
      { duration: 12 },
      { duration: 65 },
      { bonus: 'yes' },
    ]) {
      expect(errorCode(() => updateSettings(result, captain, patch, settings))).toBe(
        'INVALID_REQUEST',
      );
    }
    expect(
      errorCode(() =>
        updateSettings(result, { role: 'player', playerId: 'p1' }, { pack: 'b' }, settings),
      ),
    ).toBe('NOT_ALLOWED');
  });

  it('refreshes settings on start when an option disappeared', () => {
    const result = updateSettings(
      withPlayers('A', 'B'),
      { role: 'screen' },
      { pack: 'b' },
      settings,
    );
    const fewerPacks: GameSetting[] = [
      {
        type: 'select',
        id: 'pack',
        label: 'Pack',
        options: [{ value: 'a', label: 'A' }],
        default: 'a',
      },
    ];
    const started = startGameWithDefs(result, { role: 'screen' }, fewerPacks, 5);
    expect(started.settings).toEqual({ pack: 'a' });
    expect(started.startedAt).toBe(5);
  });

  it('cannot change settings during a game', () => {
    const playing = startGame(withPlayers('A', 'B'), { role: 'screen' });
    expect(
      errorCode(() => updateSettings(playing, { role: 'screen' }, { pack: 'b' }, settings)),
    ).toBe('WRONG_STATE');
  });
});
