import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DbEngine } from './engine.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../drizzle/', import.meta.url));

export async function applyMigrations(engine: DbEngine): Promise<void> {
  await engine.exec(
    'CREATE TABLE IF NOT EXISTS _baas_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());',
  );
  const appliedRows = await engine.query<{ name: string }>('SELECT name FROM _baas_migrations');
  const applied = new Set(appliedRows.map((row) => row.name));

  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
    await engine.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO _baas_migrations (name) VALUES ($1)', [file]);
    });
  }
}
