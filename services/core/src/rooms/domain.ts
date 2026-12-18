import {
  isValidSettingValue,
  normalizeSettings,
  PLAYER_COLOR_COUNT,
  type ErrorCode,
  type GameSetting,
  type GameSettings,
  type GameManifest,
  type PlayerPublic,
  type RoomStatus,
  type RoomView,
} from '@freepotato/protocol';

/**
 * Pure room rules. Every function returns a new Room or throws DomainError;
 * persistence, locking and messaging live in RoomService.
 */

export interface StoredPlayer extends PlayerPublic {
  /** Secret that lets this player resume their seat. Never sent to other clients. */
  token: string;
  joinedAt: number;
}

export interface Room {
  code: string;
  gameId: string;
  gameTitle: string;
  minPlayers: number;
  maxPlayers: number;
  status: RoomStatus;
  players: StoredPlayer[];
  captainId: string | null;
  /** Secret held by the screen that created the room. */
  hostToken: string;
  createdAt: number;
  /** When the current or last game started. */
  startedAt: number | null;
  settingDefs: GameSetting[];
  settings: GameSettings;
  results: unknown;
  /**
   * Players who left, newest last: joining again with the old token gives back
   * the same id, so a game still running keeps their score. Absent in rooms
   * stored before it existed.
   */
  departed?: DepartedPlayer[];
}

export interface DepartedPlayer {
  id: string;
  token: string;
  colorIndex: number;
}

/** Enough for anyone who might come back during one evening of games. */
const DEPARTED_LIMIT = 50;

/** Who performs a lobby action: the shared screen or a player. */
export type Actor = { role: 'screen' } | { role: 'player'; playerId: string };

export class DomainError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}

export function createRoom(params: {
  code: string;
  game: GameManifest;
  hostToken: string;
  now: number;
}): Room {
  return {
    code: params.code,
    gameId: params.game.id,
    gameTitle: params.game.title,
    minPlayers: params.game.minPlayers,
    maxPlayers: params.game.maxPlayers,
    status: 'lobby',
    players: [],
    captainId: null,
    hostToken: params.hostToken,
    createdAt: params.now,
    startedAt: null,
    settingDefs: params.game.settings,
    settings: normalizeSettings(params.game.settings, {}),
    results: null,
  };
}

function nextColorIndex(players: StoredPlayer[]): number {
  const used = new Set(players.map((player) => player.colorIndex));
  for (let index = 0; index < PLAYER_COLOR_COUNT; index++) {
    if (!used.has(index)) return index;
  }
  return players.length % PLAYER_COLOR_COUNT;
}

function assertNameFree(room: Room, name: string, exceptId?: string): void {
  const lowered = name.toLocaleLowerCase('ru');
  const taken = room.players.some(
    (player) => player.id !== exceptId && player.name.toLocaleLowerCase('ru') === lowered,
  );
  if (taken) throw new DomainError('NAME_TAKEN');
}

/**
 * Players may join at any status; a running game picks them up from its next round.
 * A player who left and brings their old token back as `rejoinToken` gets their
 * old id (and colour, if still free) instead of `playerId`.
 */
export function joinRoom(
  room: Room,
  params: { name: string; playerId: string; token: string; now: number; rejoinToken?: string },
): Room {
  const name = params.name.trim();
  if (room.players.length >= room.maxPlayers) throw new DomainError('ROOM_FULL');
  assertNameFree(room, name);
  const departed = room.departed ?? [];
  const returning = params.rejoinToken
    ? departed.find((entry) => entry.token === params.rejoinToken)
    : undefined;
  const colorFree =
    returning !== undefined &&
    !room.players.some((player) => player.colorIndex === returning.colorIndex);
  const player: StoredPlayer = {
    id: returning?.id ?? params.playerId,
    name,
    colorIndex: colorFree ? returning.colorIndex : nextColorIndex(room.players),
    connected: true,
    token: params.token,
    joinedAt: params.now,
  };
  return {
    ...room,
    players: [...room.players, player],
    departed: returning ? departed.filter((entry) => entry !== returning) : room.departed,
    captainId: room.captainId ?? player.id,
  };
}

/** Not during a game: the game keeps the names it started with in its standings. */
export function renamePlayer(room: Room, playerId: string, rawName: string): Room {
  if (room.status === 'playing') throw new DomainError('WRONG_STATE');
  const current = room.players.find((player) => player.id === playerId);
  if (!current) throw new DomainError('SESSION_NOT_FOUND');
  const name = rawName.trim();
  if (name === current.name) return room;
  assertNameFree(room, name, playerId);
  return {
    ...room,
    players: room.players.map((player) => (player.id === playerId ? { ...player, name } : player)),
  };
}

export function findPlayerByToken(room: Room, token: string): StoredPlayer {
  const player = room.players.find((candidate) => candidate.token === token);
  if (!player) throw new DomainError('SESSION_NOT_FOUND');
  return player;
}

export function setConnected(room: Room, playerId: string, connected: boolean): Room {
  return {
    ...room,
    players: room.players.map((player) =>
      player.id === playerId ? { ...player, connected } : player,
    ),
  };
}

/** Removes a player; the captain role passes to the longest-present remaining player. */
export function leaveRoom(room: Room, playerId: string): Room {
  const leaver = room.players.find((player) => player.id === playerId);
  if (!leaver) throw new DomainError('SESSION_NOT_FOUND');
  const players = room.players.filter((player) => player !== leaver);
  const captainId =
    room.captainId === playerId
      ? ([...players].sort((a, b) => a.joinedAt - b.joinedAt)[0]?.id ?? null)
      : room.captainId;
  const departed = [
    ...(room.departed ?? []),
    { id: leaver.id, token: leaver.token, colorIndex: leaver.colorIndex },
  ].slice(-DEPARTED_LIMIT);
  return { ...room, players, captainId, departed };
}

function assertCanControl(room: Room, actor: Actor): void {
  if (actor.role === 'screen') return;
  if (room.captainId !== actor.playerId) throw new DomainError('NOT_ALLOWED');
}

export function transferCaptain(room: Room, actor: Actor, targetId: string): Room {
  assertCanControl(room, actor);
  if (!room.players.some((player) => player.id === targetId)) {
    throw new DomainError('SESSION_NOT_FOUND');
  }
  return { ...room, captainId: targetId };
}

/**
 * Applies a settings patch from the captain or the screen. `defs` are the game's
 * current descriptors (packs may have changed since the room was created).
 */
export function updateSettings(
  room: Room,
  actor: Actor,
  patch: Record<string, unknown>,
  defs: GameSetting[],
): Room {
  assertCanControl(room, actor);
  if (room.status === 'playing') throw new DomainError('WRONG_STATE');
  for (const [id, value] of Object.entries(patch)) {
    const def = defs.find((setting) => setting.id === id);
    if (!def || !isValidSettingValue(def, value)) throw new DomainError('INVALID_REQUEST');
  }
  return {
    ...room,
    settingDefs: defs,
    settings: normalizeSettings(defs, { ...room.settings, ...patch }),
  };
}

/** `defs` refresh the settings so a removed option falls back to its default. */
export function startGame(room: Room, actor: Actor, defs: GameSetting[], now: number): Room {
  assertCanControl(room, actor);
  if (room.status === 'playing') throw new DomainError('WRONG_STATE');
  if (room.players.length < room.minPlayers) throw new DomainError('NOT_ENOUGH_PLAYERS');
  return {
    ...room,
    status: 'playing',
    startedAt: now,
    settingDefs: defs,
    settings: normalizeSettings(defs, room.settings),
    results: null,
  };
}

export function backToLobby(room: Room, actor: Actor): Room {
  assertCanControl(room, actor);
  return { ...room, status: 'lobby', results: null };
}

/** Only the screen that owns the room may close it. */
export function assertCanClose(actor: Actor): void {
  if (actor.role !== 'screen') throw new DomainError('NOT_ALLOWED');
}

export function finishGame(room: Room, results: unknown): Room {
  if (room.status !== 'playing') throw new DomainError('WRONG_STATE');
  return { ...room, status: 'finished', results };
}

export function toPublicPlayers(room: Room): PlayerPublic[] {
  return room.players.map(({ id, name, colorIndex, connected }) => ({
    id,
    name,
    colorIndex,
    connected,
  }));
}

export function toRoomView(room: Room): RoomView {
  return {
    code: room.code,
    gameId: room.gameId,
    gameTitle: room.gameTitle,
    minPlayers: room.minPlayers,
    maxPlayers: room.maxPlayers,
    status: room.status,
    players: toPublicPlayers(room),
    captainId: room.captainId,
    settingDefs: room.settingDefs,
    settings: room.settings,
  };
}
