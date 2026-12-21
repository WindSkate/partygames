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
  /** Set while the player is offline: when their last connection dropped. */
  offlineSince?: number;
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
  /**
   * Set for a player removed for being away, not one who left: their phone
   * comes back to the seat by itself when it wakes up.
   */
  absent?: { name: string };
}

/** Enough for anyone who might come back during one evening of games. */
const DEPARTED_LIMIT = 50;

/** Outside a game, a player offline this long is removed from the room. */
export const ABSENT_REMOVE_MS = 3 * 60_000;
/** A captain offline this long hands the role to a player who is online. */
export const CAPTAIN_HANDOVER_MS = 30_000;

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

export function setConnected(room: Room, playerId: string, connected: boolean, now: number): Room {
  return {
    ...room,
    players: room.players.map((player) => {
      if (player.id !== playerId || player.connected === connected) return player;
      const next: StoredPlayer = { ...player, connected, offlineSince: now };
      if (connected) delete next.offlineSince;
      return next;
    }),
  };
}

/** The longest-present player, preferring those who are online. */
function pickCaptain(players: StoredPlayer[]): string | null {
  const sorted = [...players].sort(
    (a, b) => Number(b.connected) - Number(a.connected) || a.joinedAt - b.joinedAt,
  );
  return sorted[0]?.id ?? null;
}

/** Takes a player out; `departed` is what the room remembers to let them back in. */
function removePlayer(room: Room, playerId: string, departed: DepartedPlayer | null): Room {
  const leaver = room.players.find((player) => player.id === playerId);
  if (!leaver) throw new DomainError('SESSION_NOT_FOUND');
  const players = room.players.filter((player) => player !== leaver);
  const captainId = room.captainId === playerId ? pickCaptain(players) : room.captainId;
  return {
    ...room,
    players,
    captainId,
    departed: departed
      ? [...(room.departed ?? []), departed].slice(-DEPARTED_LIMIT)
      : (room.departed ?? []).filter((entry) => entry.id !== playerId),
  };
}

/** Removes a player; the captain role passes to the longest-present remaining player. */
export function leaveRoom(room: Room, playerId: string): Room {
  const leaver = room.players.find((player) => player.id === playerId);
  if (!leaver) throw new DomainError('SESSION_NOT_FOUND');
  return removePlayer(room, playerId, {
    id: leaver.id,
    token: leaver.token,
    colorIndex: leaver.colorIndex,
  });
}

/**
 * The captain removes another player, outside a running game. Their token is
 * forgotten: they can join again, but as a new player.
 */
export function kickPlayer(room: Room, actor: Actor, targetId: string): Room {
  if (actor.role !== 'player' || room.captainId !== actor.playerId) {
    throw new DomainError('NOT_ALLOWED');
  }
  if (targetId === actor.playerId) throw new DomainError('INVALID_REQUEST');
  if (room.status === 'playing') throw new DomainError('WRONG_STATE');
  return removePlayer(room, targetId, null);
}

const isAwaySince = (player: StoredPlayer, since: number): boolean =>
  !player.connected && player.offlineSince !== undefined && player.offlineSince <= since;

/**
 * Outside a game, removes players offline for ABSENT_REMOVE_MS and hands the
 * captain role on from a captain offline for CAPTAIN_HANDOVER_MS. A running
 * game keeps everyone: it does not wait for offline players anyway.
 */
export function sweepAbsent(room: Room, now: number): Room {
  if (room.status === 'playing') return room;
  let next = room;
  for (const player of room.players) {
    if (!isAwaySince(player, now - ABSENT_REMOVE_MS)) continue;
    next = removePlayer(next, player.id, {
      id: player.id,
      token: player.token,
      colorIndex: player.colorIndex,
      absent: { name: player.name },
    });
  }
  const captain = next.players.find((player) => player.id === next.captainId);
  if (captain && isAwaySince(captain, now - CAPTAIN_HANDOVER_MS)) {
    const successor = pickCaptain(next.players);
    if (successor && next.players.some((p) => p.id === successor && p.connected)) {
      next = { ...next, captainId: successor };
    }
  }
  return next;
}

/** When sweepAbsent may next change the room, or null if nobody is away. */
export function nextSweepAt(room: Room): number | null {
  if (room.status === 'playing') return null;
  const moments: number[] = [];
  const anyoneOnline = room.players.some((player) => player.connected);
  for (const player of room.players) {
    if (player.connected || player.offlineSince === undefined) continue;
    moments.push(player.offlineSince + ABSENT_REMOVE_MS);
    if (player.id === room.captainId && anyoneOnline) {
      moments.push(player.offlineSince + CAPTAIN_HANDOVER_MS);
    }
  }
  return moments.length > 0 ? Math.min(...moments) : null;
}

/**
 * Seats again a player removed for being away, when their phone comes back
 * with its old token: same id, name and (if free) colour. Fails with
 * SESSION_NOT_FOUND if the token is unknown, the name was taken or the room
 * filled up meanwhile.
 */
export function returnAbsent(room: Room, token: string, now: number): Room {
  const entry = (room.departed ?? []).find((candidate) => candidate.token === token);
  if (!entry?.absent) throw new DomainError('SESSION_NOT_FOUND');
  try {
    return joinRoom(room, {
      name: entry.absent.name,
      playerId: entry.id,
      token,
      now,
      rejoinToken: token,
    });
  } catch (error) {
    if (error instanceof DomainError) throw new DomainError('SESSION_NOT_FOUND');
    throw error;
  }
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
