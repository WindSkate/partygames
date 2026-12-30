# freepotato

Party-games website: a shared screen (TV/PC) hosts a lobby, players join and
play from their phones. Full plan and product decisions: `docs/PLAN.md`.
Design of the second game, Potato News (in progress): `docs/POTATO_NEWS.md`.

The user does not write code by hand; the agent owns implementation and
verification. Keep the user informed with short summaries per stage.

## Layout

- `apps/web` — React + Vite SPA. Screen (TV/PC): `/` main menu, `/room/:code`
  lobby and game. Phone: `/join` (phones opening `/` land here), `/play/:code`.
  Admin panel: `/admin`, a section per game (`/admin/quiz/packs`,
  `/admin/potato-news/questions`) plus the
  site's shared parts stored by core: the screen's music for all games, with a
  switch per game (`/admin/music/tracks`), and the mascot's lobby phrases
  (`/admin/mascot/phrases`); password from `ADMIN_PASSWORD`, `admin` by
  default in development. Screen sound (music, ducking, volume, synthesized UI sounds):
  `apps/web/src/audio`.
- `services/core` — Fastify + Socket.IO: REST API, WebSocket gateway, lobbies,
  admin API (`/api/admin`: login, media upload to S3, relay to games).
- `services/game-quiz` — quiz game engine (headless, talks to core via Redis).
- `services/tts` — speech service for the screen (Python, the Kokoro-ru voice
  and RUAccent stress models baked into `infra/tts.Dockerfile`); jobs over
  Redis, MP3s cached in S3 (contract: `docs/GAME_PROTOCOL.md`, "Speech"). Its
  unit tests and a test phrase run during the image build.
- `services/game-potato-news` — Potato News engine («Потато ньюз»; design in
  `docs/POTATO_NEWS.md`); its questions, sections, reserve words and tutorial
  steps live in Postgres (schema `potato_news`), seeded once from its `seed/content.json`.
- `packages/protocol` — shared zod schemas and types for all messages.
- `packages/server-kit` — backend helpers: SQL migrations runner, DB URL.
- `services/*/migrations` — plain SQL migrations, applied on service start.
- `tests/e2e` — Playwright tests (`*.e2e.ts`).
- `scripts/` — dev tooling, e.g. the lobby smoke test.
- `content/quiz/` — specs of quiz packs with AI-generated images: questions
  plus an image prompt each, built by `npm run quiz-gen` (see below). Guide,
  prompt rules and pack ideas: `docs/QUIZ_AI_PACKS.md`.
- `infra/` — Caddy config and other deployment files.
- `compose.yaml` — the whole stack.
- `.data/` — persistent data of the Docker stack (`postgres/`, `redis/`,
  `seaweedfs/`), bind-mounted from `DATA_DIR`; gitignored. Delete a subfolder
  (with the stack stopped) to reset that service.

## Commands

- `npm install` — install all workspaces.
- `npm run infra:up` / `npm run infra:down` — start/stop Postgres, Redis,
  SeaweedFS and the speech service in Docker for local development
  (`docker compose build tts` after changing `services/tts`). Without the
  speech service games run silently.
- `npm run dev` — run core, game-quiz, game-potato-news and the Vite dev server with reload
  (web on http://localhost:5173, also reachable from phones on the LAN).
- `npm run check` — typecheck + lint + format check. Run before finishing work.
- `npm test` — unit tests (Vitest).
- `npm run smoke` — lobby and quiz flow over real sockets; needs `npm run dev`.
- `npm run smoke:news` — the same for Potato News (three players, one round).
- `npm run e2e` — Playwright: a full quiz with a screen and two phones; needs
  `npm run infra:up` (starts dev servers itself). `E2E_BASE_URL=http://localhost:8080`
  runs it against the Docker stack.
- `npm run quiz-gen -- content/quiz/<pack>.json [--only 3,7] [--upload]` —
  render a pack's images with the local ComfyUI (Flux.1 dev on
  http://127.0.0.1:8188), cached in `.data/quiz-gen/<pack>/`; `--upload` sends
  images and questions to the admin API (`--site`, default the Docker stack on
  :8080) and creates or replaces the pack with the same title. Change a
  question's `seed` to re-roll its image.
  Production (https://freepotato.org): the user runs it with `--site` and
  their own password; see "Publishing to production" in
  `docs/QUIZ_AI_PACKS.md`.
- `docker compose up --build -d` — full stack behind Caddy on
  http://localhost:8080.

## Conventions

- All code, comments, commit messages and docs are in English.
- TypeScript everywhere, strict mode. Backend `.ts` runs directly on Node via
  native type stripping: use only erasable syntax (no `enum`, `namespace`,
  parameter properties), use `import type` for types, and include the `.ts`
  extension in relative imports.
- Every message between clients, core and games is defined as a zod schema in
  `packages/protocol` and validated at the boundary.
- Game services never open WebSockets or HTTP to clients; they use the Redis
  bus, admin requests included. The contract is documented in
  `docs/GAME_PROTOCOL.md`; keep it in sync.
- Uploaded media is content-addressed (`uploads/<sha256>.<ext>`) and public
  under `/media/<key>` (Caddy in Docker, the Vite proxy in dev). Store keys,
  not URLs; build URLs with `mediaUrl` from `packages/protocol`.
- To test phones in dev, open the TV screen via the LAN IP (not localhost):
  the QR code uses the screen's own origin.
- Screen UI (`/`, `/room/:code`) is laid out in a fixed 1920×1080 canvas inside
  `ScaledStage`; use pixel sizes relative to that canvas. Phone UI is regular
  responsive layout.
- Visual style: colour and font tokens live in `apps/web/src/styles.css`
  (`ultra`, `ink`, `butter`, `spud`, `chalk`, `radish`; Unbounded for display,
  Rubik for all other text, both self-hosted). Use the tokens, not raw colours; the
  potato logo is `apps/web/src/ui/Potato.tsx`, the animated mascot that dances
  to the screen's music is `apps/web/src/ui/Mascot.tsx` (poses in
  `mascotPose.ts`, what to dance when in `choreography.ts`, beat in
  `apps/web/src/audio/beat.ts`). Preview its moves against a metronome on
  `/dev/mascot` (dev server only). The picture behind the screen is
  `apps/web/src/tv/StageBackdrop.tsx`, chosen per phase with `useBackdrop`:
  spotlights for the quiz, a newspaper page for Potato News. Its shapes must
  stay larger than the text in front of them; games share one blue style.
- When adding a new workspace package, add its `package.json` to the COPY
  lists in `infra/node-service.Dockerfile` and `infra/web.Dockerfile`
  (`npm ci` needs every workspace manifest), and a service to `compose.yaml`.
- Each backend service owns one Postgres schema; add migrations as new
  numbered `.sql` files, never edit applied ones.
- Persistent service data goes to bind mounts under `${DATA_DIR:-./.data}`,
  not named Docker volumes.
- Configuration comes from environment variables (`.env`, see `.env.example`);
  never commit secrets.
- Work on a branch per stage; commit only when the user asks.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:

- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
