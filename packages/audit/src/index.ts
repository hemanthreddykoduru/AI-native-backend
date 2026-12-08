import { createHash, randomUUID } from 'node:crypto';

export interface AuditEventInput {
  organizationId: string;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}

export interface AuditEventRecord {
  id: string;
  organizationId: string;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  prevHash: string;
  rowHash: string;
  createdAt: string;
}

export interface ChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtId?: string;
}

export interface AuditRecorder {
  append(input: AuditEventInput): Promise<AuditEventRecord>;
  listByOrg(organizationId: string): AuditEventRecord[] | Promise<AuditEventRecord[]>;
}

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|apikey|api_key|authorization|connectionstring|connection_string|privatekey|private_key/i;

export function redactMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = redactMetadata(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function computeRowHash(
  prevHash: string,
  event: Omit<AuditEventRecord, 'prevHash' | 'rowHash'>,
): string {
  const canonical = JSON.stringify({
    id: event.id,
    organizationId: event.organizationId,
    actorId: event.actorId,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    metadata: event.metadata,
    createdAt: event.createdAt,
    prevHash,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

const GENESIS_HASH = '0'.repeat(64);

export class AuditService {
  private readonly eventsByOrg = new Map<string, AuditEventRecord[]>();
  private readonly orgLocks = new Map<string, Promise<void>>();

  public async append(input: AuditEventInput): Promise<AuditEventRecord> {
    const prevLock = this.orgLocks.get(input.organizationId) ?? Promise.resolve();
    let release!: () => void;
    const nextLock = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.orgLocks.set(input.organizationId, nextLock);

    await prevLock;
    try {
      const list = this.eventsByOrg.get(input.organizationId) ?? [];
      const prevHash = list.at(-1)?.rowHash ?? GENESIS_HASH;
      const base = {
        id: randomUUID(),
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: redactMetadata(input.metadata ?? {}),
        createdAt: new Date().toISOString(),
      };
      const rowHash = computeRowHash(prevHash, base);
      const record: AuditEventRecord = { ...base, prevHash, rowHash };
      list.push(record);
      this.eventsByOrg.set(input.organizationId, list);
      return record;
    } finally {
      release();
    }
  }

  public listByOrg(organizationId: string): AuditEventRecord[] {
    return [...(this.eventsByOrg.get(organizationId) ?? [])];
  }

  public verifyChain(organizationId: string): ChainVerificationResult {
    const list = this.eventsByOrg.get(organizationId) ?? [];
    let expectedPrevHash = GENESIS_HASH;

    for (const event of list) {
      if (event.prevHash !== expectedPrevHash) {
        return { valid: false, checkedCount: list.length, brokenAtId: event.id };
      }
      const { prevHash, rowHash, ...base } = event;
      const recomputed = computeRowHash(prevHash, base);
      if (recomputed !== rowHash) {
        return { valid: false, checkedCount: list.length, brokenAtId: event.id };
      }
      expectedPrevHash = rowHash;
    }

    return { valid: true, checkedCount: list.length };
  }
}
