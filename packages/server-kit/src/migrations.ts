import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Sql } from 'postgres';

/**
 * Applies `*.sql` files from `directory` in name order, each once, inside the
 * service's own Postgres schema. Each service owns one schema and its migrations;
 * an advisory lock keeps parallel starts from applying the same file twice.
 */
export async function runMigrations(
  sql: Sql,
  options: { schema: string; directory: string },
): Promise<string[]> {
  const files = (await readdir(options.directory)).filter((file) => file.endsWith('.sql')).sort();
  const applied: string[] = [];

  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${options.schema}))`;
    await tx`create schema if not exists ${tx(options.schema)}`;
    await tx`
      create table if not exists ${tx(options.schema)}.schema_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )
    `;
    const done = new Set(
      (await tx<{ name: string }[]>`select name from ${tx(options.schema)}.schema_migrations`).map(
        (row) => row.name,
      ),
    );
    for (const file of files) {
      if (done.has(file)) continue;
      await tx.unsafe(await readFile(join(options.directory, file), 'utf8'));
      await tx`insert into ${tx(options.schema)}.schema_migrations (name) values (${file})`;
      applied.push(file);
    }
  });

  return applied;
}
