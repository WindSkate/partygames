import { describe, expect, it } from 'vitest';
import type { GameManifest } from '@freepotato/protocol';
import {
  backToLobby,
  createRoom,
  DomainError,
  findPlayerByToken,
  finishGame,
  joinRoom,
  leaveRoom,
  setConnected,
  startGame,
  toRoomView,
  transferCaptain,
  type Room,
} from './domain.ts';

const game: GameManifest = {
  id: 'quiz',
  title: 'Квиз',
  description: 'test',
  minPlayers: 2,
  maxPlayers: 3,
  version: '0',
};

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
});

describe('sessions', () => {
  it('finds a player by token and tracks connection', () => {
    const result = withPlayers('A');
    expect(findPlayerByToken(result, 't0').id).toBe('p0');
    expect(errorCode(() => findPlayerByToken(result, 'nope'))).toBe('SESSION_NOT_FOUND');
    expect(setConnected(result, 'p0', false).players[0]?.connected).toBe(false);
  });

  it('never exposes tokens in the room view', () => {
    const view = toRoomView(withPlayers('A'));
    expect(JSON.stringify(view)).not.toContain('t0');
    expect(JSON.stringify(view)).not.toContain('host');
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
});
