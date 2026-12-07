import { describe, expect, it } from 'vitest';
import { planSchemaChange, StubModelGateway, type ModelGateway } from './model-gateway.js';

describe('ModelGateway and StructuredPlanner', () => {
  it('validates structured proposal and analyzes SQL via AST', async () => {
    const gateway = new StubModelGateway();
    const result = await planSchemaChange(gateway, {
      prompt: 'Create a tasks table',
      schemaSummary: 'public.projects(id, name)',
    });

    expect(result.proposal.sql).toContain('CREATE TABLE');
    expect(result.analysis.valid).toBe(true);
    expect(result.analysis.overallRisk).toBe('safe');
  });

  it('rejects invalid SQL produced by a model', async () => {
    const badGateway: ModelGateway = {
      proposeSchemaChange: async () =>
        Promise.resolve({
          summary: 'Broken',
          sql: 'NOT VALID SQL ;;;',
          rationale: 'test',
        }),
    };

    await expect(
      planSchemaChange(badGateway, { prompt: 'x', schemaSummary: '' }),
    ).rejects.toThrow(/invalid SQL/);
  });
});
