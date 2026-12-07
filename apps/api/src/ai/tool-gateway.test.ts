import { describe, expect, it } from 'vitest';
import { AuditService } from '@repo/audit';
import { MigrationPipelineService } from '@repo/db';
import { ToolGateway } from './tool-gateway.js';

describe('ToolGateway', () => {
  const gateway = new ToolGateway({
    auditService: new AuditService(),
    migrationPipeline: new MigrationPipelineService(),
    getSchema: () => ({
      inspectedAt: new Date().toISOString(),
      tables: [
        {
          schema: 'public',
          name: 'items',
          rlsEnabled: false,
          columns: [{ name: 'id', dataType: 'uuid', isNullable: false, defaultValue: null, isPrimaryKey: true }],
        },
      ],
    }),
  });

  it('allows viewer to run read-only tools and denies draft_migration', async () => {
    const viewer = { userId: 'u1', organizationId: 'org-1', role: 'viewer' as const };
    const findings = await gateway.execute(viewer, 'list_security_findings', { projectId: 'p1' });
    expect(Array.isArray(findings)).toBe(true);

    await expect(
      gateway.execute(viewer, 'draft_migration', {
        projectId: 'p1',
        sql: 'CREATE TABLE t (id uuid PRIMARY KEY);',
      }),
    ).rejects.toThrow(/not authorized/);
  });

  it('allows developer to draft a migration on preview', async () => {
    const dev = { userId: 'u2', organizationId: 'org-1', role: 'developer' as const };
    const plan = (await gateway.execute(dev, 'draft_migration', {
      projectId: 'p1',
      sql: 'CREATE TABLE t (id uuid PRIMARY KEY);',
    })) as { environment: string };
    expect(plan.environment).toBe('preview');
  });
});
