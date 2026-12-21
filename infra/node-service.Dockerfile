# Runtime image for a Node.js backend service. TypeScript runs directly on Node
# via native type stripping, so there is no build step.
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production

# Every workspace manifest is needed for `npm ci` to validate the lockfile.
COPY package.json package-lock.json ./
COPY packages/protocol/package.json packages/protocol/
COPY packages/server-kit/package.json packages/server-kit/
COPY services/core/package.json services/core/
COPY services/game-quiz/package.json services/game-quiz/
COPY services/game-potato-news/package.json services/game-potato-news/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY packages/protocol packages/protocol
COPY packages/server-kit packages/server-kit
ARG SERVICE
COPY services/${SERVICE} services/${SERVICE}
WORKDIR /app/services/${SERVICE}

USER node
CMD ["node", "src/main.ts"]
