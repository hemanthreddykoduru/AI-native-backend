import { describe, expect, it } from 'vitest';
import { generatePolicySql, simulateRlsMatrix } from './rls-simulator.js';

describe('RLS policy templates and simulator', () => {
  it('generates valid RLS SQL for templates', () => {
    const sql = generatePolicySql('projects', 'tenant-isolation');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('organization_id');
  });

  it('simulates identity x operation x row ownership matrix', () => {
    const matrix = simulateRlsMatrix(
      'tenant-isolation',
      [
        { id: 'u1', organizationId: 'org-a', authenticated: true },
        { id: 'u2', organizationId: 'org-b', authenticated: true },
        { id: 'anon', organizationId: null, authenticated: false },
      ],
      [{ id: 'row-1', organizationId: 'org-a', ownerId: 'u1' }],
    );

    const u1Select = matrix.find((c) => c.identityId === 'u1' && c.operation === 'SELECT');
    const u2Select = matrix.find((c) => c.identityId === 'u2' && c.operation === 'SELECT');
    const anonSelect = matrix.find((c) => c.identityId === 'anon' && c.operation === 'SELECT');

    expect(u1Select?.allowed).toBe(true);
    expect(u2Select?.allowed).toBe(false);
    expect(anonSelect?.allowed).toBe(false);
  });
});
