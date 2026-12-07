import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  AppError,
  RequestResetInputSchema,
  ResetPasswordInputSchema,
  SignInInputSchema,
  SignUpInputSchema,
  VerifyEmailInputSchema,
} from '@repo/contracts';
import type { AuthService } from './auth-service.js';

export const SESSION_COOKIE_NAME = 'baas_session';

export function createAuthRoutes(authService: AuthService): Hono {
  const auth = new Hono();
  const isProd = process.env['NODE_ENV'] === 'production';

  auth.post('/sign-up', async (c) => {
    const body = SignUpInputSchema.parse(await c.req.json());
    const result = await authService.signUp(body);
    return c.json(result, 201);
  });

  auth.post('/sign-in', async (c) => {
    const body = SignInInputSchema.parse(await c.req.json());
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    const { user, session } = await authService.signIn({ ...body, ip });

    setCookie(c, SESSION_COOKIE_NAME, session.id, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'Lax',
      path: '/',
      expires: session.expiresAt,
    });

    return c.json({ user }, 200);
  });

  auth.post('/verify-email', async (c) => {
    const body = VerifyEmailInputSchema.parse(await c.req.json());
    const result = await authService.verifyEmail(body.token);
    return c.json(result, 200);
  });

  auth.post('/request-reset', async (c) => {
    const body = RequestResetInputSchema.parse(await c.req.json());
    await authService.requestPasswordReset(body.email);
    return c.json({ ok: true }, 200);
  });

  auth.post('/reset-password', async (c) => {
    const body = ResetPasswordInputSchema.parse(await c.req.json());
    await authService.resetPassword(body);
    return c.json({ ok: true }, 200);
  });

  auth.get('/session', async (c) => {
    const sessionId = getCookie(c, SESSION_COOKIE_NAME);
    if (!sessionId) {
      throw new AppError('UNAUTHORIZED', 'Not authenticated.', 'Sign in to continue.');
    }
    const result = await authService.getSession(sessionId);
    if (!result) {
      throw new AppError('UNAUTHORIZED', 'Session expired or invalid.', 'Sign in again.');
    }
    return c.json({ user: result.user }, 200);
  });

  auth.post('/sign-out', async (c) => {
    const sessionId = getCookie(c, SESSION_COOKIE_NAME);
    if (sessionId) {
      await authService.signOut(sessionId);
    }
    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    return c.json({ ok: true }, 200);
  });

  return auth;
}
