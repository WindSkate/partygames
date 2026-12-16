import {
  TAP_RACE_TARGET,
  type GameEvent,
  type PlayerPublic,
  type QuizPlayerView,
  type QuizScreenView,
} from '@freepotato/protocol';

/**
 * Placeholder game for stage 1: the first player to tap TAP_RACE_TARGET times wins.
 * It exists to exercise the core ↔ game contract and is replaced by the quiz in stage 2.
 */
export class TapRace {
  readonly #roomCode: string;
  #players: PlayerPublic[];
  readonly #taps = new Map<string, number>();
  #winnerId: string | null = null;

  constructor(roomCode: string, players: PlayerPublic[]) {
    this.#roomCode = roomCode;
    this.#players = players;
  }

  /** Events that publish the full current state (used on start and roster changes). */
  snapshot(): GameEvent[] {
    return [this.#screenView(), ...this.#players.map((player) => this.#playerView(player.id))];
  }

  setPlayers(players: PlayerPublic[]): GameEvent[] {
    this.#players = players;
    return this.snapshot();
  }

  tap(playerId: string): GameEvent[] {
    if (this.#winnerId || !this.#players.some((player) => player.id === playerId)) return [];
    const taps = (this.#taps.get(playerId) ?? 0) + 1;
    this.#taps.set(playerId, taps);
    if (taps < TAP_RACE_TARGET) return [this.#screenView(), this.#playerView(playerId)];

    this.#winnerId = playerId;
    return [
      ...this.snapshot(),
      {
        type: 'finished',
        roomCode: this.#roomCode,
        results: { winnerId: playerId, taps: Object.fromEntries(this.#taps) },
      },
    ];
  }

  #screenView(): GameEvent {
    const view: QuizScreenView = {
      kind: 'tap-race',
      target: TAP_RACE_TARGET,
      players: this.#players.map((player) => ({ ...player, taps: this.#taps.get(player.id) ?? 0 })),
      winnerId: this.#winnerId,
    };
    return { type: 'screen-view', roomCode: this.#roomCode, view };
  }

  #playerView(playerId: string): GameEvent {
    const view: QuizPlayerView = {
      kind: 'tap-race',
      target: TAP_RACE_TARGET,
      taps: this.#taps.get(playerId) ?? 0,
      finished: this.#winnerId !== null,
      won: this.#winnerId === playerId,
    };
    return { type: 'player-view', roomCode: this.#roomCode, playerId, view };
  }
}
