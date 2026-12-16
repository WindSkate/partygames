# Game service protocol

A game is a headless service that talks to `core` only through Redis. It never
serves HTTP or WebSockets to players, so it can be written in any language with
a Redis client. The source of truth for every message is the zod schemas in
`packages/protocol/src` (`bus.ts`, `games.ts`, `redis-keys.ts`).

## 1. Register in the catalog

Every `GAME_HEARTBEAT_INTERVAL_MS` (10 s) write the manifest as JSON:

```
SET games:manifest:<gameId> <manifest JSON> EX 30
```

```json
{
  "id": "quiz",
  "title": "Квиз",
  "description": "…",
  "minPlayers": 1,
  "maxPlayers": 12,
  "version": "0.1.0"
}
```

`core` lists the game while the key exists and refuses to start a room if no
instance is subscribed to the game's command channel.

## 2. Receive commands

Subscribe to `games:<gameId>:commands`. Each message is a JSON object with a
`type`:

| type      | fields                            | meaning                                                      |
| --------- | --------------------------------- | ------------------------------------------------------------ |
| `start`   | `roomCode`, `players`, `settings` | A room started this game. Create its state.                  |
| `stop`    | `roomCode`                        | The room left the game (back to lobby). Drop its state.      |
| `players` | `roomCode`, `players`             | Roster changed mid-game: join, leave, disconnect, reconnect. |
| `input`   | `roomCode`, `playerId`, `payload` | A player sent input. `payload` is game-defined; validate it. |

`players` is the full roster: `{ id, name, colorIndex, connected }[]`.
Players may join mid-game; include them from the next round.

## 3. Publish events

Publish JSON to `games:events`:

| type          | fields                          | meaning                                                           |
| ------------- | ------------------------------- | ----------------------------------------------------------------- |
| `screen-view` | `roomCode`, `view`              | What the shared screen shows now.                                 |
| `player-view` | `roomCode`, `playerId?`, `view` | What one player sees; without `playerId`, what every player sees. |
| `finished`    | `roomCode`, `results`           | The game is over. The room shows "play again" / "back to lobby".  |

Views are game-defined JSON. Publish the **whole** current view each time, not
a diff: `core` stores the latest screen view and each player's latest view, and
replays them to a reloaded screen or a reconnecting phone. The game's web UI
(`apps/web/src/games/<gameId>/`) parses and renders them. Views for a room
that is back in the lobby are ignored.

The server owns all timing (question timers, deadlines). Put absolute deadlines
(epoch milliseconds) into views; clients only render the countdown.

## Delivery guarantees

Redis pub/sub is fire-and-forget: a message sent while a service is down is
lost. A restarted game service loses its in-memory games; the room must be
returned to the lobby and restarted. This is acceptable for the MVP.
