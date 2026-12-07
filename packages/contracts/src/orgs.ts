import { z } from 'zod';

export const RoleSchema = z.enum(['owner', 'admin', 'developer', 'viewer']);
export type Role = z.infer<typeof RoleSchema>;

export const CreateOrganizationInputSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
});

export const CreateProjectInputSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
});

export const InviteMemberInputSchema = z.object({
  email: z.string().email(),
  role: RoleSchema.exclude(['owner']),
});

export const AcceptInvitationInputSchema = z.object({
  token: z.string().min(1),
});
