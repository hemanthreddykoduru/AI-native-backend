import { createHash, randomUUID } from 'node:crypto';
import { analyzeSql, type SqlAnalysisResult } from './sql-analyzer.js';

export interface ChangePlan {
  id: string;
  projectId: string;
  environment: 'main' | 'preview';
  sql: string;
  payloadSha256: string;
  analysis: SqlAnalysisResult;
  previewPassed: boolean;
  appliedAt: string | null;
}

export interface ApprovalRecord {
  id: string;
  changeId: string;
  payloadSha256: string;
  environment: 'main' | 'preview';
  approverId: string;
  expiresAt: number;
  consumedAt: number | null;
}

export function sha256Sql(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

export class MigrationPipelineService {
  private readonly plans = new Map<string, ChangePlan>();
  private readonly approvals = new Map<string, ApprovalRecord>();
  private readonly now: () => number;

  constructor(options: { now?: () => number } = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  public createChangePlan(input: {
    projectId: string;
    environment: 'main' | 'preview';
    sql: string;
  }): ChangePlan {
    const analysis = analyzeSql(input.sql);
    if (!analysis.valid) {
      throw new Error(`SQL analysis failed: ${analysis.error ?? 'invalid SQL'}`);
    }
    const plan: ChangePlan = {
      id: randomUUID(),
      projectId: input.projectId,
      environment: input.environment,
      sql: input.sql,
      payloadSha256: sha256Sql(input.sql),
      analysis,
      previewPassed: false,
      appliedAt: null,
    };
    this.plans.set(plan.id, plan);
    return plan;
  }

  public markPreviewPassed(changeId: string): ChangePlan {
    const plan = this.plans.get(changeId);
    if (!plan) throw new Error('Change plan not found.');
    plan.previewPassed = true;
    return plan;
  }

  public approveChange(input: {
    changeId: string;
    approverId: string;
    ttlMs?: number;
  }): ApprovalRecord {
    const plan = this.plans.get(input.changeId);
    if (!plan) throw new Error('Change plan not found.');
    const approval: ApprovalRecord = {
      id: randomUUID(),
      changeId: plan.id,
      payloadSha256: plan.payloadSha256,
      environment: plan.environment,
      approverId: input.approverId,
      expiresAt: this.now() + (input.ttlMs ?? 15 * 60_000),
      consumedAt: null,
    };
    this.approvals.set(approval.id, approval);
    return approval;
  }

  public applyChange(input: {
    changeId: string;
    approvalId: string;
    sql: string;
  }): ChangePlan {
    const plan = this.plans.get(input.changeId);
    if (!plan) throw new Error('Change plan not found.');
    if (!plan.previewPassed) {
      throw new Error('Preview branch validation must pass before applying.');
    }

    const approval = this.approvals.get(input.approvalId);
    if (!approval || approval.changeId !== plan.id) {
      throw new Error('Approval not found for this change.');
    }
    if (approval.consumedAt !== null) {
      throw new Error('Approval has already been consumed.');
    }
    if (approval.expiresAt <= this.now()) {
      throw new Error('Approval has expired.');
    }
    const currentHash = sha256Sql(input.sql);
    if (approval.payloadSha256 !== currentHash || plan.payloadSha256 !== currentHash) {
      throw new Error('Payload hash mismatch: approval voided.');
    }
    if (approval.environment !== plan.environment) {
      throw new Error('Environment mismatch: approval voided.');
    }

    approval.consumedAt = this.now();
    plan.appliedAt = new Date(this.now()).toISOString();
    return plan;
  }
}
