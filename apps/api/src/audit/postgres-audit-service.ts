import type { AuditRecorder } from '@repo/audit';
import type { ChainVerificationResult } from '@repo/audit';
import { ControlPlane } from '@repo/db';

export class PostgresAuditService implements AuditRecorder {
  constructor(private readonly controlPlane: ControlPlane) {}

  public append(input: Parameters<AuditRecorder['append']>[0]) {
    return this.controlPlane.appendAudit(input);
  }

  public listByOrg(organizationId: string) {
    return this.controlPlane.listAudit(organizationId);
  }

  public verifyChain(organizationId: string): Promise<ChainVerificationResult> {
    return this.controlPlane.verifyAuditChain(organizationId);
  }
}
