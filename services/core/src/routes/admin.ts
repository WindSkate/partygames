import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  AdminGameRequestSchema,
  AdminLoginSchema,
  GameMusicSwitchUpdateSchema,
  MascotPhraseCreateSchema,
  MascotPhraseUpdateSchema,
  TrackCreateSchema,
  TrackUpdateSchema,
  type AdminMusic,
  type AdminErrorCode,
  type AdminSession,
} from '@freepotato/protocol';
import {
  ADMIN_COOKIE,
  LoginThrottle,
  clearedSessionCookie,
  createSessionToken,
  passwordMatches,
  readCookie,
  sessionCookie,
  verifySessionToken,
} from '../admin/auth.ts';
import { MEDIA_BODY_LIMIT, storeMedia } from '../admin/media.ts';
import type { Deps } from '../deps.ts';
import type { GameAdminRelay } from '../games/admin-relay.ts';
import { getGame, listGames } from '../games/registry.ts';
import { createPhrase, deletePhrase, isPhraseId, listPhrases, updatePhrase } from '../mascot.ts';
import {
  createTrack,
  deleteTrack,
  isTrackId,
  listSwitches,
  listTracks,
  setSwitch,
  updateTrack,
} from '../music.ts';

const STATUS: Record<AdminErrorCode, number> = {
  ADMIN_DISABLED: 503,
  UNAUTHORIZED: 401,
  WRONG_PASSWORD: 401,
  TOO_MANY_ATTEMPTS: 429,
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  UNSUPPORTED_MEDIA: 415,
  TOO_LARGE: 413,
  GAME_NOT_AVAILABLE: 503,
  TIMEOUT: 504,
  INTERNAL: 500,
};

function fail(reply: FastifyReply, error: AdminErrorCode) {
  return reply.code(STATUS[error]).send({ error });
}

/** A whole pack with hundreds of questions fits comfortably. */
const GAME_REQUEST_BODY_LIMIT = 4 * 1024 * 1024;

export interface AdminRouteOptions {
  deps: Deps;
  relay: GameAdminRelay;
  password: string;
  bucket: string;
}

/**
 * Admin panel API under `/api/admin`: login, media upload, the mascot's
 * phrases, the screen's music, game content requests.
 */
export function registerAdminRoutes(app: FastifyInstance, options: AdminRouteOptions): void {
  const { deps, relay, password, bucket } = options;
  const enabled = password !== '';
  const throttle = new LoginThrottle();
  const authenticated = (cookieHeader: string | undefined) =>
    verifySessionToken(password, readCookie(cookieHeader, ADMIN_COOKIE));

  void app.register(
    async (admin) => {
      // Oversized or unknown bodies are rejected by Fastify before a handler runs.
      admin.setErrorHandler((error: { statusCode?: number; code?: string }, request, reply) => {
        if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return fail(reply, 'TOO_LARGE');
        if (error.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE')
          return fail(reply, 'UNSUPPORTED_MEDIA');
        if (error.statusCode && error.statusCode < 500) return fail(reply, 'INVALID_REQUEST');
        request.log.error({ err: error }, 'admin request failed');
        return fail(reply, 'INTERNAL');
      });

      admin.get('/session', async (request) => {
        const session: AdminSession = {
          enabled,
          authenticated: enabled && authenticated(request.headers.cookie),
        };
        return session;
      });

      admin.post('/login', async (request, reply) => {
        if (!enabled) return fail(reply, 'ADMIN_DISABLED');
        if (!throttle.allowed(request.ip)) return fail(reply, 'TOO_MANY_ATTEMPTS');
        const body = AdminLoginSchema.safeParse(request.body);
        if (!body.success) return fail(reply, 'INVALID_REQUEST');
        if (!passwordMatches(password, body.data.password)) {
          throttle.fail(request.ip);
          request.log.warn({ ip: request.ip }, 'admin login failed');
          return fail(reply, 'WRONG_PASSWORD');
        }
        throttle.reset(request.ip);
        return reply
          .header('set-cookie', sessionCookie(createSessionToken(password)))
          .send({ enabled, authenticated: true } satisfies AdminSession);
      });

      admin.post('/logout', async (_request, reply) =>
        reply
          .header('set-cookie', clearedSessionCookie())
          .send({ enabled, authenticated: false } satisfies AdminSession),
      );

      // Everything below needs a session.
      await admin.register(async (secured) => {
        secured.addHook('onRequest', async (request, reply) => {
          if (!enabled) return fail(reply, 'ADMIN_DISABLED');
          if (!authenticated(request.headers.cookie)) return fail(reply, 'UNAUTHORIZED');
        });

        // Files are sent as the raw request body; the type is detected from the bytes.
        secured.addContentTypeParser(
          ['application/octet-stream'],
          { parseAs: 'buffer', bodyLimit: MEDIA_BODY_LIMIT },
          (_request, body, done) => done(null, body),
        );
        secured.addContentTypeParser(
          /^(image|audio)\//,
          { parseAs: 'buffer', bodyLimit: MEDIA_BODY_LIMIT },
          (_request, body, done) => done(null, body),
        );

        secured.post('/media', async (request, reply) => {
          if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
            return fail(reply, 'INVALID_REQUEST');
          }
          await deps.ensureBucket();
          const stored = await storeMedia(deps.s3, bucket, request.body);
          if (!stored.ok) return fail(reply, stored.error);
          return reply.code(201).send(stored.media);
        });

        secured.get('/mascot/phrases', async () => ({ phrases: await listPhrases(deps.sql) }));

        secured.post('/mascot/phrases', async (request, reply) => {
          const body = MascotPhraseCreateSchema.safeParse(request.body);
          if (!body.success) return fail(reply, 'INVALID_REQUEST');
          return reply.code(201).send(await createPhrase(deps.sql, body.data.text));
        });

        secured.patch<{ Params: { id: string } }>('/mascot/phrases/:id', async (request, reply) => {
          const body = MascotPhraseUpdateSchema.safeParse(request.body);
          if (!body.success) return fail(reply, 'INVALID_REQUEST');
          const phrase = isPhraseId(request.params.id)
            ? await updatePhrase(deps.sql, request.params.id, body.data)
            : null;
          return phrase ? reply.send(phrase) : fail(reply, 'NOT_FOUND');
        });

        secured.delete<{ Params: { id: string } }>(
          '/mascot/phrases/:id',
          async (request, reply) => {
            const deleted =
              isPhraseId(request.params.id) && (await deletePhrase(deps.sql, request.params.id));
            return deleted ? reply.code(204).send() : fail(reply, 'NOT_FOUND');
          },
        );

        secured.get('/music', async () => {
          const [tracks, games] = await Promise.all([
            listTracks(deps.sql),
            listGames(deps.redis).then((manifests) => listSwitches(deps.sql, manifests)),
          ]);
          return { tracks, games } satisfies AdminMusic;
        });

        secured.post('/music/tracks', async (request, reply) => {
          const body = TrackCreateSchema.safeParse(request.body);
          if (!body.success) return fail(reply, 'INVALID_REQUEST');
          return reply.code(201).send(await createTrack(deps.sql, body.data));
        });

        secured.patch<{ Params: { id: string } }>('/music/tracks/:id', async (request, reply) => {
          const body = TrackUpdateSchema.safeParse(request.body);
          if (!body.success) return fail(reply, 'INVALID_REQUEST');
          const track = isTrackId(request.params.id)
            ? await updateTrack(deps.sql, request.params.id, body.data)
            : null;
          return track ? reply.send(track) : fail(reply, 'NOT_FOUND');
        });

        secured.delete<{ Params: { id: string } }>('/music/tracks/:id', async (request, reply) => {
          const deleted =
            isTrackId(request.params.id) && (await deleteTrack(deps.sql, request.params.id));
          return deleted ? reply.code(204).send() : fail(reply, 'NOT_FOUND');
        });

        secured.put<{ Params: { gameId: string } }>(
          '/music/games/:gameId',
          async (request, reply) => {
            const { gameId } = request.params;
            const body = GameMusicSwitchUpdateSchema.safeParse(request.body);
            if (!body.success || !/^[a-z0-9-]+$/.test(gameId)) {
              return fail(reply, 'INVALID_REQUEST');
            }
            const saved = await setSwitch(deps.sql, gameId, body.data);
            const title = (await getGame(deps.redis, gameId))?.title ?? gameId;
            return reply.send({ gameId, title, ...saved });
          },
        );

        secured.post<{ Params: { gameId: string } }>(
          '/games/:gameId',
          { bodyLimit: GAME_REQUEST_BODY_LIMIT },
          async (request, reply) => {
            const body = AdminGameRequestSchema.safeParse(request.body);
            if (!body.success || !/^[a-z0-9-]+$/.test(request.params.gameId)) {
              return fail(reply, 'INVALID_REQUEST');
            }
            const result = await relay.request(
              request.params.gameId,
              body.data.action,
              body.data.payload,
            );
            if (!result.ok) return fail(reply, result.error);
            return reply.send({ result: result.result });
          },
        );
      });
    },
    { prefix: '/api/admin' },
  );
}
