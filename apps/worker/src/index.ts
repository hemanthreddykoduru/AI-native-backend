import type { AuditService, ChainVerificationResult } from '@repo/audit';
import { loadEnv } from '@repo/config';

export function startWorker(): { status: string } {
  loadEnv();
  return { status: 'ready' };
}

export function verifyAuditChains(
  auditService: AuditService,
  organizationIds: string[],
): Record<string, ChainVerificationResult> {
  const results: Record<string, ChainVerificationResult> = {};
  for (const orgId of organizationIds) {
    results[orgId] = auditService.verifyChain(orgId);
  }
  return results;
}
