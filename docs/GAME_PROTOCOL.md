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
  "version": "0.2.0",
  "settings": [
    {
      "type": "number",
      "id": "questionDuration",
      "label": "Время на ответ",
      "min": 10,
      "max": 60,
      "step": 5,
      "unit": "сек",
      "default": 30
    }
  ]
}
```

`settings` describes the lobby settings (`select`, `number`, `toggle`; see
`GameSettingSchema`). core shows them to the captain, validates every change
against the current manifest and passes the chosen values in `start`. Since
the manifest is rewritten on every heartbeat, options can change at runtime
(the quiz lists its question packs this way); values that disappear fall back
to their defaults when a game starts.

A `select` setting may set `"display": "cards"` for the choice that defines the
game's content (the quiz's question pack). The lobby screen then shows every
option as a card, with the chosen one highlighted, so the whole room sees what
the captain picks; the captain's phone shows the same cards. Options may carry
`description` and `badge` (a short fact such as "24 вопроса"), shown on the
cards only. The screen shows one such setting; mark at most one per game.

`music` (optional) asks the shared screen for background music, as two lists
of tracks `{ id, title, key, bpm }` (`GameMusicSchema`; `key` is a media key,
`bpm` may be null):

```json
"music": {
  "lobby": [{ "id": "3", "title": "Вальс", "key": "uploads/<sha256>.mp3", "bpm": 96 }],
  "game": []
}
```

The screen plays one random `lobby` track at a time in the game's lobby and on
its results screen, and a shuffled loop of `game` tracks while a game runs,
crossfading between them. Volume and mute are the screen's own settings. The
screen reads the manifest through `GET /api/games/<gameId>` every 15 s. The
main menu has no music. A game without music leaves the field out; the music
belongs to the game, so a game may also manage it any other way in its own
screen module. The screen module can fade the music out for a sound of its own
(`screenAudio.holdDuck()` in `apps/web/src/audio/engine.ts`), as the quiz does
while a question's sound plays.

`core` lists the game while the key exists and refuses to start a room if no
instance is subscribed to the game's command channel.

## 2. Receive commands

Subscribe to `games:<gameId>:commands`. Each message is a JSON object with a
`type`:

| type      | fields                            | meaning                                                           |
| --------- | --------------------------------- | ----------------------------------------------------------------- |
| `start`   | `roomCode`, `players`, `settings` | A room started (or restarted) this game. Create its state.        |
| `stop`    | `roomCode`                        | The room left the game (back to lobby or closed). Drop its state. |
| `players` | `roomCode`, `players`             | Roster changed mid-game: join, leave, disconnect, reconnect.      |
| `input`   | `roomCode`, `playerId`, `payload` | A player sent input. `payload` is game-defined; validate it.      |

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
(epoch milliseconds) into views; clients only render the countdown. Browsers
align their clocks with core through the `clock:sync` socket event, and core
and game services share the host clock.

## 4. Admin requests (optional)

The admin panel (`/admin`) edits game content, such as the quiz's question
packs and music. The browser calls core (`POST /api/admin/games/<gameId>` with
`{ action, payload }`); core checks the admin session and relays the request
over Redis, so a game still needs no HTTP server.

Subscribe to `games:<gameId>:admin`. Each message is
`{ requestId, action, payload }` (`GameAdminRequestSchema`). Validate
`payload` for the `action` and publish exactly one reply to
`games:admin-replies`:

```
{ "requestId": "…", "ok": true, "result": { } }
{ "requestId": "…", "ok": false, "error": "INVALID_REQUEST" | "NOT_FOUND" | "INTERNAL" }
```

core waits 10 s for the reply, then answers the browser with `TIMEOUT`. If
nobody is subscribed to the channel, the browser gets `GAME_NOT_AVAILABLE`.
Actions and their schemas are game-defined; the quiz's are in
`packages/protocol/src/games/quiz-admin.ts` (`packs.list`, `packs.get`,
`packs.create`, `packs.save`, `packs.delete`; `music.list`, `music.create`,
`music.update`, `music.delete`). When content that the manifest lists changes,
refresh the manifest at once instead of waiting for the next heartbeat.

The admin panel is organised per game: `/admin` lists the games, and each game
has its own sections at `/admin/<gameId>/<section>` (the quiz: `packs`,
`music`). A new game adds its sections to `adminGames` in
`apps/web/src/admin/games.tsx` and its pages under `apps/web/src/admin/<gameId>/`.

## Storage

A game that needs a database owns its own Postgres schema (the quiz uses
`quiz`) and applies its SQL migrations at startup with `runMigrations` from
`packages/server-kit`. core stores every finished game in
`core.game_sessions` (players, settings and the `results` payload).

Media files (images, audio) are uploaded through core (`POST /api/admin/media`)
into the S3 bucket. A game stores only their keys (`uploads/<sha256>.<ext>`)
and puts public URLs (`/media/<key>`, see `mediaUrl`) into its views.

## Delivery guarantees

Redis pub/sub is fire-and-forget: a message sent while a service is down is
lost. A restarted game service loses its in-memory games; the room must be
returned to the lobby and restarted. This is acceptable for the MVP.
