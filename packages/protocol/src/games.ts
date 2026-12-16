import { z } from 'zod';

/** Manifest a game service publishes to Redis so core can list it in the catalog. */
export const GameManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  description: z.string(),
  minPlayers: z.number().int().min(1),
  maxPlayers: z.number().int().min(1),
  version: z.string(),
});
export type GameManifest = z.infer<typeof GameManifestSchema>;

/** How long a manifest lives in Redis without a heartbeat refresh. */
export const GAME_MANIFEST_TTL_SECONDS = 30;
/** How often game services refresh their manifest. */
export const GAME_HEARTBEAT_INTERVAL_MS = 10_000;
