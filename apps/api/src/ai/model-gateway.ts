import { AppError, ProposedChangeSchema, type ProposedChange } from '@repo/contracts';
import { analyzeSql, type SqlAnalysisResult } from '@repo/db';

export interface ModelGateway {
  proposeSchemaChange(input: {
    prompt: string;
    schemaSummary: string;
  }): Promise<ProposedChange>;
}

export class StubModelGateway implements ModelGateway {
  public async proposeSchemaChange(input: {
    prompt: string;
    schemaSummary: string;
  }): Promise<ProposedChange> {
    const cleanName = input.prompt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'items';

    return Promise.resolve({
      summary: `Create table ${cleanName}`,
      sql: `CREATE TABLE ${cleanName} (id uuid PRIMARY KEY DEFAULT uuidv7(), organization_id uuid NOT NULL, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());`,
      rlsPolicySql: `ALTER TABLE ${cleanName} ENABLE ROW LEVEL SECURITY;`,
      rationale: `Generated from prompt against schema: ${input.schemaSummary.slice(0, 60)}`,
    });
  }
}

export interface PlannedChangeResult {
  proposal: ProposedChange;
  analysis: SqlAnalysisResult;
}

export async function planSchemaChange(
  gateway: ModelGateway,
  input: { prompt: string; schemaSummary: string },
): Promise<PlannedChangeResult> {
  const raw = await gateway.proposeSchemaChange(input);
  const proposal = ProposedChangeSchema.parse(raw);
  const analysis = analyzeSql(proposal.sql);
  if (!analysis.valid) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Model produced invalid SQL: ${analysis.error ?? 'parse error'}`,
      'Refine your prompt and try again.',
    );
  }
  return { proposal, analysis };
}
