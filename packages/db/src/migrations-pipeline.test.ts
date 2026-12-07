import { describe, expect, it } from 'vitest';
import { MigrationPipelineService } from './migrations-pipeline.js';

describe('MigrationPipelineService', () => {
  it('applies a change after preview pass and hash-bound approval, and rejects reuse', () => {
    const pipeline = new MigrationPipelineService();
    const sql = 'CREATE TABLE notes (id uuid PRIMARY KEY);';
    const plan = pipeline.createChangePlan({ projectId: 'p1', environment: 'main', sql });

    const approval = pipeline.approveChange({ changeId: plan.id, approverId: 'u1' });
    expect(() =>
      pipeline.applyChange({ changeId: plan.id, approvalId: approval.id, sql }),
    ).toThrow(/Preview branch/);

    pipeline.markPreviewPassed(plan.id);
    const applied = pipeline.applyChange({ changeId: plan.id, approvalId: approval.id, sql });
    expect(applied.appliedAt).toBeTruthy();

    expect(() =>
      pipeline.applyChange({ changeId: plan.id, approvalId: approval.id, sql }),
    ).toThrow(/consumed/);
  });

  it('voids approval when SQL payload changes or expires', () => {
    let now = 1_000_000;
    const pipeline = new MigrationPipelineService({ now: () => now });
    const sql = 'CREATE TABLE notes (id uuid PRIMARY KEY);';
    const plan = pipeline.createChangePlan({ projectId: 'p1', environment: 'main', sql });
    pipeline.markPreviewPassed(plan.id);

    const approval = pipeline.approveChange({ changeId: plan.id, approverId: 'u1', ttlMs: 500 });

    expect(() =>
      pipeline.applyChange({
        changeId: plan.id,
        approvalId: approval.id,
        sql: 'DROP TABLE notes;',
      }),
    ).toThrow(/voided/);

    now += 1_000;
    expect(() =>
      pipeline.applyChange({ changeId: plan.id, approvalId: approval.id, sql }),
    ).toThrow(/expired/);
  });
});
