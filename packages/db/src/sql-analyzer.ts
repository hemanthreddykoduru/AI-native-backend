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

export function analyzeSql(sql: string): SqlAnalysisResult {
  let ast: Statement[];
  try {
    ast = parse(sql);
  } catch (err) {
    return {
      valid: false,
      overallRisk: 'blocked',
      statements: [],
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
