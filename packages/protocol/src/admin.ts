import { z } from 'zod';

/**
 * Admin HTTP API of core (`/api/admin/*`). Protected by the password from
 * `ADMIN_PASSWORD`; a successful login sets an HttpOnly session cookie.
 * Errors come back as `{ error: AdminErrorCode }` with a matching HTTP status.
 */

export const AdminErrorCodeSchema = z.enum([
  'ADMIN_DISABLED',
  'UNAUTHORIZED',
  'WRONG_PASSWORD',
  'TOO_MANY_ATTEMPTS',
  'INVALID_REQUEST',
  'NOT_FOUND',
  'UNSUPPORTED_MEDIA',
  'TOO_LARGE',
  'GAME_NOT_AVAILABLE',
  'TIMEOUT',
  'INTERNAL',
]);
export type AdminErrorCode = z.infer<typeof AdminErrorCodeSchema>;

export const AdminErrorBodySchema = z.object({ error: AdminErrorCodeSchema });

/** `GET /api/admin/session` */
export const AdminSessionSchema = z.object({
  /** False when no admin password is configured on the server. */
  enabled: z.boolean(),
  authenticated: z.boolean(),
});
export type AdminSession = z.infer<typeof AdminSessionSchema>;

/** `POST /api/admin/login` */
export const AdminLoginSchema = z.object({ password: z.string().min(1).max(200) });

/**
 * `POST /api/admin/games/:gameId`: core relays `{ action, payload }` to the game
 * service over Redis (see `GameAdminRequestSchema`) and returns its `result`.
 */
export const AdminGameRequestSchema = z.object({
  action: z.string().min(1).max(100),
  payload: z.unknown().optional(),
});
export type AdminGameRequest = z.infer<typeof AdminGameRequestSchema>;
