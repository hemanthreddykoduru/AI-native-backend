import type { SchemaInspectionResult } from './introspect.js';

export type FindingSeverity = 'info' | 'medium' | 'high' | 'critical';

export interface SecurityFinding {
  id: string;
  severity: FindingSeverity;
  rule: string;
  table: string;
  message: string;
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
];

export function assertSafeExternalHost(hostname: string): void {
  const clean = hostname.trim().replace(/^\[|\]$/g, '');
  if (!clean) {
    throw new Error('Hostname is required.');
  }
  for (const pattern of PRIVATE_HOST_PATTERNS) {
    if (pattern.test(clean)) {
      throw new Error(`SSRF blocked: private or metadata host "${clean}" is not allowed.`);
    }
  }
}

export function runGuardianAudit(schema: SchemaInspectionResult): SecurityFinding[] {
  const findings: SecurityFinding[] = [];

  for (const table of schema.tables) {
    const fullName = `${table.schema}.${table.name}`;
    if (!table.rlsEnabled) {
      findings.push({
        id: `rls:${fullName}`,
        severity: 'high',
        rule: 'RLS_DISABLED',
        table: fullName,
        message: `Table ${fullName} does not have Row-Level Security enabled.`,
      });
    }

    const hasPrimaryKey = table.columns.some((c) => c.isPrimaryKey);
    if (!hasPrimaryKey) {
      findings.push({
        id: `pk:${fullName}`,
        severity: 'medium',
        rule: 'MISSING_PRIMARY_KEY',
        table: fullName,
        message: `Table ${fullName} has no primary key.`,
      });
    }
  }

  return findings;
}
