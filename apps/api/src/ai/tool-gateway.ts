import { authz, type Action, type Actor } from '@repo/authz';
import type { AuditService } from '@repo/audit';
import { AppError } from '@repo/contracts';
import {
  MigrationPipelineService,
  runGuardianAudit,
  type SchemaInspectionResult,
} from '@repo/db';

export type ToolName = 'inspect_schema' | 'list_security_findings' | 'list_audit_events' | 'draft_migration';

const TOOL_PERMISSIONS: Record<ToolName, Action> = {
  inspect_schema: 'project:read',
  list_security_findings: 'project:read',
  list_audit_events: 'org:read',
  draft_migration: 'project:update',
};

export interface ToolGatewayDeps {
  auditService: AuditService;
  migrationPipeline: MigrationPipelineService;
  getSchema: (projectId: string) => SchemaInspectionResult;
}

export class ToolGateway {
  constructor(private readonly deps: ToolGatewayDeps) {}

  public async execute(
    actor: Actor,
    toolName: ToolName,
    args: { projectId?: string; sql?: string },
  ): Promise<unknown> {
    const requiredAction = TOOL_PERMISSIONS[toolName];
    if (!authz.can(actor, requiredAction, { organizationId: actor.organizationId })) {
      throw new AppError(
        'FORBIDDEN',
        `Actor is not authorized to run tool "${toolName}".`,
        'Request the required role from an organization admin.',
      );
    }

    if (toolName === 'inspect_schema') {
      if (!args.projectId) {
        throw new AppError('VALIDATION_ERROR', 'projectId is required.', 'Provide projectId.');
      }
      return this.deps.getSchema(args.projectId);
    }

    if (toolName === 'list_security_findings') {
      if (!args.projectId) {
        throw new AppError('VALIDATION_ERROR', 'projectId is required.', 'Provide projectId.');
      }
      return runGuardianAudit(this.deps.getSchema(args.projectId));
    }

    if (toolName === 'list_audit_events') {
      return this.deps.auditService.listByOrg(actor.organizationId);
    }

    if (!args.projectId || !args.sql) {
      throw new AppError(
        'VALIDATION_ERROR',
        'projectId and sql are required.',
        'Provide projectId and sql.',
      );
    }

    const plan = this.deps.migrationPipeline.createChangePlan({
      projectId: args.projectId,
      environment: 'preview',
      sql: args.sql,
    });

    await this.deps.auditService.append({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: 'migration.drafted',
      resourceType: 'change_plan',
      resourceId: plan.id,
      metadata: { overallRisk: plan.analysis.overallRisk },
    });

    return plan;
  }
}
