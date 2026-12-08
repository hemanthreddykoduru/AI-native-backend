import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { loadEnv } from '@repo/config';
import {
  applyMigrations,
  ControlPlane,
  openEngine,
  ProjectRuntime,
} from '@repo/db';
import { createApp } from './app.js';
import { PostgresAuditService } from './audit/postgres-audit-service.js';
import { ConsoleEmailAdapter } from './auth/email.js';
import { PostgresAuthService } from './auth/postgres-auth-service.js';
import { PostgresOrgService } from './orgs/postgres-org-service.js';
import { LocalObjectStorage } from './storage/local-storage.js';

for (const candidate of [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../../.env')]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

const env = loadEnv();
const connectionString = process.env['DATABASE_URL'];
const dataDir = process.env['BAAS_DATA_DIR'] ?? path.resolve(process.cwd(), '.data');

const engine = await openEngine({
  connectionString,
  dataDir: path.join(dataDir, 'control'),
});
await applyMigrations(engine);

const controlPlane = new ControlPlane(engine);
const runtime = new ProjectRuntime({
  dataDir,
  adminConnectionString: connectionString,
});
const emailAdapter = new ConsoleEmailAdapter();
const authService = new PostgresAuthService(controlPlane, { emailAdapter });
const orgService = new PostgresOrgService(controlPlane, runtime);
const auditService = new PostgresAuditService(controlPlane);
const storage = new LocalObjectStorage(path.join(dataDir, 'storage'));

const app = createApp({
  authService,
  orgService,
  emailAdapter,
  auditService,
  dataApi: { controlPlane, runtime, authService, orgService, storage },
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  const mode = connectionString ? 'postgres' : 'embedded postgres (PGlite)';
  console.info(`[api] listening on http://localhost:${String(info.port)} using ${mode}`);
  console.info(`[api] data directory: ${dataDir}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await runtime.close();
  await engine.close();
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
