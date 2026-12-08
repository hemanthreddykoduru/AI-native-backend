import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb } from './client.js';
import { runMigrations } from './migrate.js';
import { auditEvents, organizations, users } from './schema.js';

function dockerAvailable(): boolean {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// This integration suite needs a container runtime; skip it where Docker is
// unavailable instead of failing the whole suite on the host.
describe.skipIf(!dockerAvailable())('control-plane schema and migrations', () => {
  let container: StartedPostgreSqlContainer | undefined;
  let connectionString: string;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18-alpine').start();
    connectionString = container.getConnectionUri();
  }, 60_000);

  afterAll(async () => {
    await container?.stop();
  });

  it('applies migrations from empty and is repeatable', async () => {
    await runMigrations(connectionString);
    await runMigrations(connectionString);

    const { db, sql } = createDb(connectionString);
    try {
      const [org] = await db
        .insert(organizations)
        .values({ name: 'Acme', slug: 'acme' })
        .returning();
      expect(org?.id).toBeTruthy();

      const [user] = await db
        .insert(users)
        .values({ email: 'alice@acme.test', name: 'Alice' })
        .returning();
      expect(user?.id).toBeTruthy();
    } finally {
      await sql.end();
    }
  });

  it('prevents app_user from updating or deleting audit_events', async () => {
    const { db, sql } = createDb(connectionString);
    try {
      const [org] = await db
        .insert(organizations)
        .values({ name: 'Audit Org', slug: 'audit-org' })
        .returning();
      if (!org) throw new Error('Expected org');

      const [event] = await db
        .insert(auditEvents)
        .values({
          organizationId: org.id,
          action: 'org.created',
          resourceType: 'organization',
          resourceId: org.id,
          prevHash: '0'.repeat(64),
          rowHash: '1'.repeat(64),
        })
        .returning();
      if (!event) throw new Error('Expected audit event');

      for (const statement of [
        `UPDATE audit_events SET action = 'tampered' WHERE id = '${event.id}'`,
        `DELETE FROM audit_events WHERE id = '${event.id}'`,
      ]) {
        await expect(
          sql.begin(async (tx) => {
            await tx.unsafe(`SET LOCAL ROLE app_user`);
            await tx.unsafe(`SELECT set_config('app.organization_id', '${org.id}', true)`);
            await tx.unsafe(statement);
          }),
        ).rejects.toMatchObject({ code: '42501' });
      }
    } finally {
      await sql.end();
    }
  });
});
