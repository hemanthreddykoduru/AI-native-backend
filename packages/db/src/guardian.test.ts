import { describe, expect, it } from 'vitest';
import { assertSafeExternalHost, runGuardianAudit } from './guardian.js';

describe('Guardian v0 and SSRF guard', () => {
  it('flags tables without RLS or primary keys', () => {
    const findings = runGuardianAudit({
      inspectedAt: new Date().toISOString(),
      tables: [
        {
          schema: 'public',
          name: 'logs',
          rlsEnabled: false,
          columns: [{ name: 'msg', dataType: 'text', isNullable: true, defaultValue: null, isPrimaryKey: false }],
        },
        {
          schema: 'public',
          name: 'projects',
          rlsEnabled: true,
          columns: [{ name: 'id', dataType: 'uuid', isNullable: false, defaultValue: 'uuidv7()', isPrimaryKey: true }],
        },
      ],
    });

    expect(findings.map((f) => f.rule)).toEqual(['RLS_DISABLED', 'MISSING_PRIMARY_KEY']);
  });

  it('blocks private and metadata hosts for external Postgres', () => {
    expect(() => {
      assertSafeExternalHost('169.254.169.254');
    }).toThrow(/SSRF blocked/);
    expect(() => {
      assertSafeExternalHost('10.0.0.5');
    }).toThrow(/SSRF blocked/);
    expect(() => {
      assertSafeExternalHost('localhost');
    }).toThrow(/SSRF blocked/);
    expect(() => {
      assertSafeExternalHost('db.example.com');
    }).not.toThrow();
  });
});
