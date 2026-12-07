import { z } from 'zod';

export const SignUpInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
});

export const SignInInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});

export const VerifyEmailInputSchema = z.object({
  token: z.string().min(1),
});

export const RequestResetInputSchema = z.object({
  email: z.string().email(),
});

export const ResetPasswordInputSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const AuthUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  emailVerified: z.boolean(),
});

export type AuthUser = z.infer<typeof AuthUserSchema>;
