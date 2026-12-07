export type PolicyTemplateId = 'tenant-isolation' | 'owner-only' | 'public-read-auth-write';
export type SqlOperation = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

export interface SimIdentity {
  id: string;
  organizationId: string | null;
  authenticated: boolean;
}

export interface SimRow {
  id: string;
  organizationId: string;
  ownerId: string;
}

export interface MatrixCell {
  identityId: string;
  operation: SqlOperation;
  rowId: string;
  allowed: boolean;
}

export function generatePolicySql(tableName: string, template: PolicyTemplateId): string {
  switch (template) {
    case 'tenant-isolation':
      return `ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY;\nCREATE POLICY ${tableName}_tenant_isolation ON ${tableName}\n  USING (organization_id = current_setting('app.organization_id', true)::uuid);`;
    case 'owner-only':
      return `ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY;\nCREATE POLICY ${tableName}_owner_only ON ${tableName}\n  USING (owner_id = current_setting('app.user_id', true)::uuid);`;
    case 'public-read-auth-write':
      return `ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY;\nCREATE POLICY ${tableName}_public_read ON ${tableName} FOR SELECT USING (true);\nCREATE POLICY ${tableName}_auth_write ON ${tableName} FOR ALL USING (current_setting('app.user_id', true) IS NOT NULL);`;
  }
}

export function simulateRlsMatrix(
  template: PolicyTemplateId,
  identities: SimIdentity[],
  rows: SimRow[],
): MatrixCell[] {
  const operations: SqlOperation[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
  const results: MatrixCell[] = [];

  for (const identity of identities) {
    for (const row of rows) {
      for (const operation of operations) {
        let allowed = false;
        if (template === 'tenant-isolation') {
          allowed = identity.authenticated && identity.organizationId === row.organizationId;
        } else if (template === 'owner-only') {
          allowed = identity.authenticated && identity.id === row.ownerId;
        } else {
          allowed = operation === 'SELECT' ? true : identity.authenticated;
        }
        results.push({ identityId: identity.id, operation, rowId: row.id, allowed });
      }
    }
  }

  return results;
}
