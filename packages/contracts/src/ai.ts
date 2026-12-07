import { z } from 'zod';

export const ProposedChangeSchema = z.object({
  summary: z.string().min(1),
  sql: z.string().min(1),
  rlsPolicySql: z.string().optional(),
  rationale: z.string().min(1),
});

export type ProposedChange = z.infer<typeof ProposedChangeSchema>;
