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
  zero points.
- **TV scaling.** TV browsers often render at a fixed, oversized zoom that
  cannot be changed. The screen UI is laid out on a fixed 1920×1080 virtual
  canvas and scaled with a CSS transform to fit any viewport (letterboxed).
  On top of that the user can adjust the scale (`+`/`-`/`0` keys, on-screen
  controls reachable with a TV remote, `?scale=` URL parameter); the value is
  persisted in `localStorage`. Shrinking below 100% also covers TV overscan.
  Phone UI is a regular responsive layout.

## Quiz game (first module)

- Screen: question, 4 answer options, timer (30 s by default, configurable in
  lobby settings). The server owns the timer; clients count down to a server
  deadline.
- Phone: full answer texts on same-coloured buttons. Tapping selects an option
  (accent colour); the choice can be changed until the player taps "Confirm";
  after that it is locked.
- The round ends early when everyone has answered.
- Reveal: the correct answer is shown; on the phone the player's chosen option
  turns green (correct) or red (wrong). The screen shows who chose what, then
  an intermediate leaderboard.
- Scoring: points for a correct answer plus a speed bonus (can be disabled in
  settings).
- End of game: final results table, saved to Postgres.
- Questions are stored as packs in the database. Seed packs are loaded from
  JSON once; after that packs are edited in the admin panel.
- Media: a question may have an image (shown on the screen next to the
  question) and a sound (played by the screen during the question; if the
  browser blocks autoplay, a button starts it). Phones show text only.

## Admin panel (stage 3)

- `/admin`, a regular responsive page, protected by one password
  (`ADMIN_PASSWORD`). A login sets a signed HttpOnly cookie for 7 days;
  failed logins are throttled per address.
- Packs: create, edit (title, description, questions with four options, the
  right one, image and sound), reorder and delete questions, delete packs,
  import and export as JSON (the seed pack format). Empty packs are drafts
  and are not offered in the lobby.
- Uploads go through core, which checks the real file type by its bytes
  (JPG, PNG, WebP, GIF; MP3, OGG, WAV, M4A, WebM audio), limits the size
  (10 MB images, 20 MB audio) and stores the file in S3 under its content
  hash. Files are served publicly and cached forever under `/media`.
- Unused media files are not cleaned up yet.

## Stages

0. **Foundation** — monorepo, docker compose (Postgres, Redis, SeaweedFS,
   Caddy), lint/format/typecheck, `CLAUDE.md`, TV scaling component, service
   stubs with health checks and game registry.
1. **Platform** — create lobby, join by code/QR, live player list, reconnect,
   captain, game catalog, the `core ↔ game` contract.
2. **Quiz** — game loop, timer, answers, scoring, results, Playwright e2e test.
3. **Content** — admin UI for question packs (password protected), media
   upload to S3, images/audio in questions.
4. **Polish** — large TV UI, animations, sounds, mobile UX, edge cases (kick,
   rename, joining mid-game).
5. **VPS deployment** — production compose, environment variables, Postgres
   backups (`pg_dump`; data already lives in plain folders under `DATA_DIR`).
6. Second game, possibly in another language.

Each stage is developed on its own branch and merged into `main` via a PR.
