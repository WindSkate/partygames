# freepotato — project plan

freepotato is a party-games website. A shared screen (TV or PC) opens the site,
picks a game and creates a lobby. Players join the lobby from their smartphones
and play together in real time.

## Architecture

```
 TV/PC (screen)          Player smartphones
      │  WebSocket             │  WebSocket
      └──────────┬─────────────┘
           ┌─────▼─────┐
 Caddy ───►│   core    │  lobbies, players, room codes, reconnects, captain
 (proxy)   └─────┬─────┘
                 │ Redis (message bus + live state)
        ┌────────┴────────┐
  ┌─────▼──────┐   ┌──────▼──────┐
  │ game-quiz  │   │ game-xxx    │  ← any language
  └─────┬──────┘   └─────────────┘
        │
   Postgres (question packs, game history)   S3 (images, audio, video)
```

Key principle: **clients talk only to `core`; game services never hold
WebSockets.** `core` solves the shared problems once (lobbies, joining by code,
reconnecting sleeping phones, captain role, start button). A game service is a
headless engine: it consumes events (`game started`, `player X sent Y`) and
publishes view state for the screen and for each player. Communication goes
through Redis with a JSON contract defined in `packages/protocol`, so a game
can be written in any language that has a Redis client.

Each game service registers itself in Redis with a manifest (id, title, player
limits) and a heartbeat TTL; `core` builds the game catalog from those entries.

## Stack

| Part        | Choice                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web         | React + Vite + TypeScript + Tailwind. One SPA: `/` and `/room/:code` — shared screen, `/join` and `/play/:code` — phone. Each game's UI is a lazily loaded module. |
| core        | Node.js + TypeScript, Fastify + Socket.IO                                                                                                                          |
| game-quiz   | Node.js + TypeScript                                                                                                                                               |
| Protocol    | `packages/protocol`: zod schemas, exportable to JSON Schema for other languages                                                                                    |
| Database    | PostgreSQL via postgres.js; plain SQL migrations per service schema (`packages/server-kit`)                                                                        |
| Cache / bus | Redis                                                                                                                                                              |
| Files       | SeaweedFS (S3-compatible; code uses only the S3 API)                                                                                                               |
| Proxy       | Caddy inside compose: `/api`, `/ws`, `/media`, static files                                                                                                        |
| Tests       | Vitest (unit), Playwright (e2e: one screen + several phones)                                                                                                       |
| Repo        | npm workspaces monorepo                                                                                                                                            |

Backend TypeScript runs directly on Node (native type stripping), so there is no
backend build step; `tsc` is used only for type checking.

## Product decisions

- **Captain.** The first player to join becomes captain: their phone shows the
  start button and lobby settings. The captain role can be passed on. The
  screen also has a start button (convenient on a PC).
- **Joining.** The screen shows a 4-letter room code and a QR code. A player
  enters a name and appears in the lobby. A session token in browser storage
  returns the player to their seat after the phone sleeps or reloads.
- **Accounts.** None in the MVP, players have names only. The admin panel is
  protected by one password from `.env`.
- **Late join.** A player joining mid-game enters from the next question with
  as many points as the last player in the standings (the lowest score), so
  they are not hopelessly behind. A player who left and joins again from the
  same browser comes back under their old id (the phone keeps the token of the
  seat it left), so a running game gives them back their place and score.
- **Rename.** A player can change their name in the lobby (same uniqueness
  rules as joining).
- **Removing players.** Outside a running game the captain can remove any
  other player from their phone (the screen cannot); the removed phone is told
  so and may join again as a new player. Players who are away clean up by
  themselves: outside a game, a player offline for 3 minutes is removed, and a
  captain offline for 30 seconds hands the role to the longest-present player
  who is online. A removed player's phone that wakes up gets the seat back
  silently (same id, name and colour) unless the name was taken or the room
  filled up meanwhile. During a game nobody is removed: the game does not wait
  for offline players anyway.
- **TV scaling.** TV browsers often render at a fixed, oversized zoom that
  cannot be changed. The screen UI is laid out on a fixed 1920×1080 virtual
  canvas and scaled with a CSS transform to fit any viewport (letterboxed).
  On top of that the user can adjust the scale (`+`/`-`/`0` keys, on-screen
  controls reachable with a TV remote, `?scale=` URL parameter); the value is
  persisted in `localStorage`. Shrinking below 100% also covers TV overscan.
  Phone UI is a regular responsive layout.

## What is built

Stages 0–4 are done; the quiz is complete. The details live in the code and
in `docs/GAME_PROTOCOL.md`; what a new game can reuse:

- **Platform.** Lobbies with room codes and QR, reconnects, captain, rename,
  late join, the game catalog from manifests, lobby settings (including
  `cards` for the setting that picks content), game history in
  `core.game_sessions`.
- **Quiz.** Question packs with images and sounds, a server-owned timer,
  speed bonus, reveal, standings, results. Seed packs and AI-illustrated packs
  (`content/quiz/`, `docs/QUIZ_AI_PACKS.md`).
- **Admin panel.** `/admin`, one password, a section per game over the admin
  relay; media uploads checked by their bytes and stored in S3 under their
  content hash. Unused media files are not cleaned up yet.
- **Screen sound.** One music library for all games, stored by core (tracks
  with BPM, for the lobby or for the game), switched on or off per game in
  the admin panel; crossfades, ducking for a sound of the game's own
  (`screenAudio.holdDuck()`, also for speech later), mute and volumes
  reachable with a TV remote, UI sounds synthesized in code
  (`apps/web/src/audio`). The quiz's old `quiz.music_tracks` table was copied
  into core and is to be dropped by a later quiz migration.
- **Mascot.** The SVG potato on the screen dances to the music's beat, reacts
  to game events and says lobby phrases edited in the admin panel.
- **Polish.** Phase animations, TV readability (no screen text below 24 px),
  phone UX: wake lock, vibration, no accidental zoom, reconnecting banner.

## Stages

0. **Foundation** — done.
1. **Platform** — done.
2. **Quiz** — done.
3. **Content** (admin panel, media) — done.
4. **Polish** (rename and late join, game music, mascot, animations and
   sounds) — done.
5. **VPS deployment** — production runs at https://freepotato.org. Still to
   add: Postgres backups (`pg_dump`; data already lives in plain folders under
   `DATA_DIR`).
6. **Second game: Potato News** («Потато ньюз») — in progress. Players write
   interview answers, get hands of each other's words and lay out tabloid
   headlines that the screen reads aloud. Rules, screens, the speech service
   and sub-stages: `docs/POTATO_NEWS.md`.

Each stage is developed on its own branch and merged into `main` via a PR.
