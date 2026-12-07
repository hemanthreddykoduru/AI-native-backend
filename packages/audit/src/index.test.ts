import { describe, expect, it } from 'vitest';
import { AuditService } from './index.js';

describe('AuditService hash chain', () => {
  it('verifies a valid chain and redacts sensitive metadata', async () => {
    const audit = new AuditService();
    const e1 = await audit.append({
      organizationId: 'org-1',
      actorId: 'user-1',
      action: 'org.created',
      resourceType: 'organization',
      resourceId: 'org-1',
      metadata: { name: 'Acme', password: 'secret', nested: { apiKey: '123' } },
    });
    const e2 = await audit.append({
      organizationId: 'org-1',
      actorId: 'user-1',
      action: 'project.created',
      resourceType: 'project',
      resourceId: 'proj-1',
    });

    expect(e1.metadata['password']).toBe('[REDACTED]');
    expect((e1.metadata['nested'] as Record<string, unknown>)['apiKey']).toBe('[REDACTED]');
    expect(e2.prevHash).toBe(e1.rowHash);

    const result = audit.verifyChain('org-1');
    expect(result).toEqual({ valid: true, checkedCount: 2 });
  });

  it('detects tampering in the chain', async () => {
    const audit = new AuditService();
    await audit.append({
      organizationId: 'org-2',
      actorId: 'user-1',
      action: 'org.created',
      resourceType: 'organization',
      resourceId: 'org-2',
    });
    await audit.append({
      organizationId: 'org-2',
      actorId: 'user-1',
      action: 'project.created',
      resourceType: 'project',
      resourceId: 'proj-2',
    });

    const events = audit.listByOrg('org-2');
    if (events[0]) {
      events[0].action = 'tampered.action';
    }

    const result = audit.verifyChain('org-2');
    expect(result.valid).toBe(false);
    expect(result.brokenAtId).toBe(events[0]?.id);
  });

  it('keeps a consistent chain under concurrent writes', async () => {
    const audit = new AuditService();
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        audit.append({
          organizationId: 'org-concurrent',
          actorId: 'user-1',
          action: `event.${String(i)}`,
          resourceType: 'project',
          resourceId: `proj-${String(i)}`,
        }),
      ),
    );

    const result = audit.verifyChain('org-concurrent');
    expect(result).toEqual({ valid: true, checkedCount: 20 });
  });
});
