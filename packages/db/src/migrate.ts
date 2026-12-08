import { applyMigrations } from './migrations.js';
import { openEngine } from './engine.js';

export async function runMigrations(connectionString: string): Promise<void> {
  const engine = await openEngine({ connectionString });
  try {
    await applyMigrations(engine);
  } finally {
    await engine.close();
  }
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) {
  const engine = await openEngine({
    connectionString: process.env['DATABASE_URL'],
    dataDir: process.env['BAAS_DATA_DIR'] ?? '.data/control',
  });
  await applyMigrations(engine);
  await engine.close();
}
