# freepotato

Party-games website: a shared screen (TV/PC) hosts a lobby, players join and
play from their phones. Full plan and product decisions: `docs/PLAN.md`.

The user does not write code by hand; the agent owns implementation and
verification. Keep the user informed with short summaries per stage.

## Layout

- `apps/web` — React + Vite SPA. Screen (TV/PC): `/` main menu, `/room/:code`
  lobby and game. Phone: `/join` (phones opening `/` land here), `/play/:code`.
- `services/core` — Fastify + Socket.IO: REST API, WebSocket gateway, lobbies.
- `services/game-quiz` — quiz game engine (headless, talks to core via Redis).
- `packages/protocol` — shared zod schemas and types for all messages.
- `packages/server-kit` — backend helpers: SQL migrations runner, DB URL.
- `services/*/migrations` — plain SQL migrations, applied on service start.
- `tests/e2e` — Playwright tests (`*.e2e.ts`).
- `scripts/` — dev tooling, e.g. the lobby smoke test.
- `infra/` — Caddy config and other deployment files.
- `compose.yaml` — the whole stack.

## Commands

- `npm install` — install all workspaces.
- `npm run infra:up` / `npm run infra:down` — start/stop Postgres, Redis,
  SeaweedFS in Docker for local development.
- `npm run dev` — run core, game-quiz and the Vite dev server with reload
  (web on http://localhost:5173, also reachable from phones on the LAN).
- `npm run check` — typecheck + lint + format check. Run before finishing work.
- `npm test` — unit tests (Vitest).
- `npm run smoke` — lobby and quiz flow over real sockets; needs `npm run dev`.
- `npm run e2e` — Playwright: a full quiz with a screen and two phones; needs
  `npm run infra:up` (starts dev servers itself). `E2E_BASE_URL=http://localhost:8080`
  runs it against the Docker stack.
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
- Game services never open WebSockets to clients; they use the Redis bus.
  The contract is documented in `docs/GAME_PROTOCOL.md`; keep it in sync.
- To test phones in dev, open the TV screen via the LAN IP (not localhost):
  the QR code uses the screen's own origin.
- Screen UI (`/`, `/room/:code`) is laid out in a fixed 1920×1080 canvas inside
  `ScaledStage`; use pixel sizes relative to that canvas. Phone UI is regular
  responsive layout.
- Visual style: colour and font tokens live in `apps/web/src/styles.css`
  (`ultra`, `ink`, `butter`, `spud`, `chalk`, `radish`; Unbounded for display,
  Onest for text, both self-hosted). Use the tokens, not raw colours; the
  potato mascot is `apps/web/src/ui/Potato.tsx`.
- When adding a new workspace package, add its `package.json` to the COPY
  lists in `infra/node-service.Dockerfile` and `infra/web.Dockerfile`
  (`npm ci` needs every workspace manifest), and a service to `compose.yaml`.
- Each backend service owns one Postgres schema; add migrations as new
  numbered `.sql` files, never edit applied ones.
- Configuration comes from environment variables (`.env`, see `.env.example`);
  never commit secrets.
- Work on a branch per stage; commit only when the user asks.
