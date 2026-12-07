import { describe, expect, it } from 'vitest';
import { analyzeSql, type SqlRiskLevel } from './sql-analyzer.js';

const CORPUS: Array<{ sql: string; expected: SqlRiskLevel }> = [
  { sql: 'CREATE TABLE items (id uuid PRIMARY KEY, name text NOT NULL);', expected: 'safe' },
  { sql: 'CREATE INDEX items_name_idx ON items (name);', expected: 'safe' },
  { sql: 'ALTER TABLE items ADD COLUMN active boolean DEFAULT true;', expected: 'review' },
  { sql: 'ALTER TABLE items DROP COLUMN active;', expected: 'destructive' },
  { sql: 'DROP TABLE items;', expected: 'destructive' },
  { sql: 'TRUNCATE TABLE items;', expected: 'destructive' },
  { sql: 'DELETE FROM items;', expected: 'destructive' },
  { sql: 'UPDATE items SET name = \'x\';', expected: 'destructive' },
  { sql: 'DELETE FROM items WHERE id = \'123\';', expected: 'review' },
  { sql: 'NOT VALID SQL ;;;', expected: 'blocked' },
];

describe('SQL analyzer (AST-based)', () => {
  it('achieves 100% recall on the versioned corpus', () => {
    for (const entry of CORPUS) {
      const result = analyzeSql(entry.sql);
      expect(result.overallRisk).toBe(entry.expected);
    }
  });
});
