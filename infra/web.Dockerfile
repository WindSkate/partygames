# Builds the SPA and serves it with Caddy, which also routes /api, /ws and /media.
FROM node:26-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/server-kit/package.json packages/server-kit/
COPY services/core/package.json services/core/
COPY services/game-quiz/package.json services/game-quiz/
COPY services/game-potato-news/package.json services/game-potato-news/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY tsconfig.base.json ./
COPY packages/protocol packages/protocol
COPY apps/web apps/web
RUN npm run build -w @freepotato/web

FROM caddy:2-alpine
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
