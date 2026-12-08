import { z } from 'zod';

export const ProjectSignUpInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const ProjectSignInInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});

export const SqlExecInputSchema = z.object({
  sql: z.string().min(1).max(100_000),
});

export const StorageBucketInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(63)
    .regex(/^[a-z0-9][a-z0-9._-]*$/),
});

export type ProjectSignUpInput = z.infer<typeof ProjectSignUpInputSchema>;
export type ProjectSignInInput = z.infer<typeof ProjectSignInInputSchema>;
