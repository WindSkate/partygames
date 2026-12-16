/** Redis key layout shared by core and every game service (any language). */
export const RedisKeys = {
  gameManifest: (gameId: string) => `games:manifest:${gameId}`,
  gameManifestPattern: 'games:manifest:*',
  room: (code: string) => `room:${code}`,
  roomViews: (code: string) => `room:${code}:views`,
} as const;
