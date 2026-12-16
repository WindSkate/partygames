/**
 * Postgres connection string: DATABASE_URL if set (Docker), otherwise built from
 * the POSTGRES_* variables in .env for a database published on localhost (dev).
 */
export function databaseUrlFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  const user = env.POSTGRES_USER ?? 'freepotato';
  const password = env.POSTGRES_PASSWORD ?? 'freepotato';
  const database = env.POSTGRES_DB ?? 'freepotato';
  return `postgres://${user}:${password}@localhost:5432/${database}`;
}
