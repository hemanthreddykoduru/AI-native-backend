import { parse, type Statement } from 'pgsql-ast-parser';

export type SqlRiskLevel = 'safe' | 'review' | 'destructive' | 'blocked';

export interface AnalyzedStatement {
  type: string;
  risk: SqlRiskLevel;
  reason: string;
}

export interface SqlAnalysisResult {
  valid: boolean;
  overallRisk: SqlRiskLevel;
  statements: AnalyzedStatement[];
  error?: string;
  unparsed?: boolean;
}

const RISK_ORDER: Record<SqlRiskLevel, number> = {
  safe: 0,
  review: 1,
  destructive: 2,
  blocked: 3,
};

function classifyStatement(stmt: Statement): AnalyzedStatement {
  switch (stmt.type) {
    case 'select':
    case 'create table':
    case 'create index':
      return { type: stmt.type, risk: 'safe', reason: 'Additive or read-only statement.' };

    case 'alter table': {
      const hasDrop = stmt.changes.some(
        (c) => c.type === 'drop column' || c.type === 'drop constraint',
      );
      if (hasDrop) {
        return {
          type: stmt.type,
          risk: 'destructive',
          reason: 'ALTER TABLE drops a column or constraint.',
        };
      }
      return { type: stmt.type, risk: 'review', reason: 'ALTER TABLE modifies existing schema.' };
    }

    case 'drop table':
    case 'drop index':
    case 'truncate table':
      return {
        type: stmt.type,
        risk: 'destructive',
        reason: 'Drops or truncates database objects/data.',
      };

    case 'delete':
      if (!stmt.where) {
        return {
          type: stmt.type,
          risk: 'destructive',
          reason: 'DELETE without WHERE clause.',
        };
      }
      return { type: stmt.type, risk: 'review', reason: 'DELETE with WHERE clause.' };

    case 'update':
      if (!stmt.where) {
        return {
          type: stmt.type,
          risk: 'destructive',
          reason: 'UPDATE without WHERE clause.',
        };
      }
      return { type: stmt.type, risk: 'review', reason: 'UPDATE with WHERE clause.' };

    default:
      return {
        type: stmt.type,
        risk: 'review',
        reason: `Statement type "${stmt.type}" requires manual review.`,
      };
  }
}

function classifyUnparsedStatement(statement: string): SqlRiskLevel {
  const text = statement.trim();
  if (!text) return 'safe';

  if (/^alter\s+table\b[\s\S]*\benable\s+row\s+level\s+security/i.test(text)) return 'safe';
  if (/^alter\s+table\b[\s\S]*\bforce\s+row\s+level\s+security/i.test(text)) return 'safe';
  if (/^create\s+(policy|trigger)\b/i.test(text)) return 'review';
  if (/^alter\s+policy\b/i.test(text)) return 'review';
  if (/^drop\s+policy\b/i.test(text)) return 'review';
  if (/^(grant|revoke)\b/i.test(text)) return 'review';
  if (/^create\s+(table|schema|extension|index)\b/i.test(text)) return 'safe';
  if (/^create\s+(function|procedure|view|type|role|sequence)\b/i.test(text)) return 'review';
  if (/^drop\s+(table|schema|database|index|view|function|trigger|type|sequence)\b/i.test(text)) {
    return 'destructive';
  }
  if (/^truncate\b/i.test(text)) return 'destructive';
  if (/^disable\s+row\s+level\s+security\b/i.test(text)) return 'destructive';
  if (/^delete\b/i.test(text)) {
    return /\bwhere\b/i.test(text) ? 'review' : 'destructive';
  }
  if (/^(select|insert|update|comment|set|begin|commit|rollback|analyze|vacuum)\b/i.test(text)) {
    return 'review';
  }
  if (/^alter\s+table\b/i.test(text)) {
    if (/\bdrop\s+(column|constraint)\b/i.test(text)) return 'destructive';
    return 'review';
  }
  return 'blocked';
}

/**
 * pgsql-ast-parser does not model every Postgres statement (notably RLS
 * policies, GRANT and `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`). When the
 * full parse fails we fall back to a conservative statement classifier so
 * valid Supabase-style DDL can still be previewed; unrecognized input stays
 * blocked.
 */
function analyzeUnparsed(sql: string): SqlAnalysisResult {
  const statements = sql
    .split(';')
    .map((statement) => statement.replace(/--[^\n]*/g, '').trim())
    .filter((statement) => statement.length > 0)
    .map((statement) => {
      const risk = classifyUnparsedStatement(statement);
      return {
        type: 'unparsed',
        risk,
        reason: 'Statement uses syntax beyond the SQL parser; classified conservatively.',
      } satisfies AnalyzedStatement;
    });

  const blocked = statements.some((statement) => statement.risk === 'blocked');
  let overallRisk: SqlRiskLevel = 'safe';
  for (const statement of statements) {
    if (RISK_ORDER[statement.risk] > RISK_ORDER[overallRisk]) {
      overallRisk = statement.risk;
    }
  }

  return {
    valid: !blocked && statements.length > 0,
    overallRisk: blocked ? 'blocked' : overallRisk,
    statements,
    ...(blocked || statements.length === 0
      ? { error: 'Unsupported or unrecognized SQL statement.' }
      : {}),
    unparsed: true,
  };
}

export function analyzeSql(sql: string): SqlAnalysisResult {
  let ast: Statement[];
  try {
    ast = parse(sql);
  } catch (err) {
    const fallback = analyzeUnparsed(sql);
    if (fallback.valid) return fallback;
    return {
      ...fallback,
      error: err instanceof Error ? err.message : 'Failed to parse SQL.',
    };
  }

  const statements = ast.map(classifyStatement);
  let overallRisk: SqlRiskLevel = 'safe';
  for (const s of statements) {
    if (RISK_ORDER[s.risk] > RISK_ORDER[overallRisk]) {
      overallRisk = s.risk;
    }
  }

  return {
    valid: true,
    overallRisk,
    statements,
  };
}
