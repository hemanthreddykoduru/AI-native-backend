import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(connectionString: string): Promise<void> {
  const sql = postgres(connectionString, { max: 1 });
  try {
    const db = drizzle(sql);
    const migrationsFolder = path.resolve(__dirname, '../drizzle');
    await migrate(db, { migrationsFolder });
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) {
  const url =
    process.env['DATABASE_URL'] ?? 'postgres://postgres:postgres@localhost:5432/baas_control';
  await runMigrations(url);
}
