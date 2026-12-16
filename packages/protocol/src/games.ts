import { z } from 'zod';

/**
 * Lobby setting a game exposes. core stores the values per room, the captain
 * edits them, and the game receives them in the `start` command.
 */
export const GameSettingSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('select'),
    id: z.string(),
    label: z.string(),
    options: z.array(z.object({ value: z.string(), label: z.string() })).min(1),
    default: z.string(),
  }),
  z.object({
    type: z.literal('number'),
    id: z.string(),
    label: z.string(),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
    unit: z.string().optional(),
    default: z.number(),
  }),
  z.object({
    type: z.literal('toggle'),
    id: z.string(),
    label: z.string(),
    default: z.boolean(),
  }),
]);
export type GameSetting = z.infer<typeof GameSettingSchema>;

export type SettingValue = string | number | boolean;
export type GameSettings = Record<string, SettingValue>;

export function isValidSettingValue(setting: GameSetting, value: unknown): value is SettingValue {
  switch (setting.type) {
    case 'select':
      return typeof value === 'string' && setting.options.some((option) => option.value === value);
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return false;
      if (value < setting.min || value > setting.max) return false;
      // Value must sit on the step grid starting at min (with a float tolerance).
      const steps = (value - setting.min) / setting.step;
      return Math.abs(steps - Math.round(steps)) < 1e-9;
    }
    case 'toggle':
      return typeof value === 'boolean';
  }
}

/** Keeps valid values, fills everything else with defaults, drops unknown keys. */
export function normalizeSettings(
  settings: GameSetting[],
  values: Record<string, unknown>,
): GameSettings {
  const result: GameSettings = {};
  for (const setting of settings) {
    const value = values[setting.id];
    result[setting.id] = isValidSettingValue(setting, value) ? value : setting.default;
  }
  return result;
}

/** Manifest a game service publishes to Redis so core can list it in the catalog. */
export const GameManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  description: z.string(),
  minPlayers: z.number().int().min(1),
  maxPlayers: z.number().int().min(1),
  version: z.string(),
  settings: z.array(GameSettingSchema).default([]),
});
export type GameManifest = z.infer<typeof GameManifestSchema>;

/** How long a manifest lives in Redis without a heartbeat refresh. */
export const GAME_MANIFEST_TTL_SECONDS = 30;
/** How often game services refresh their manifest. */
export const GAME_HEARTBEAT_INTERVAL_MS = 10_000;
