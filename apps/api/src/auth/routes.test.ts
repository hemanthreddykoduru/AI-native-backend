import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryAuthService } from './auth-service.js';
import { ConsoleEmailAdapter } from './email.js';

function extractToken(text: string): string {
  const parts = text.split(': ');
  return parts[1] ?? '';
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0] ?? '';
}

describe('platform auth routes', () => {
  it('supports sign-up, email verification, sign-in, session, and sign-out', async () => {
    const emailAdapter = new ConsoleEmailAdapter();
    const authService = new InMemoryAuthService({ emailAdapter });
    const app = createApp({ authService });

    // 1. Sign up
    const signUpRes = await app.request('/api/auth/sign-up', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'correct-horse-battery',
        name: 'Alice',
      }),
    });
    expect(signUpRes.status).toBe(201);
    const signUpBody = (await signUpRes.json()) as { user: { emailVerified: boolean } };
    expect(signUpBody.user.emailVerified).toBe(false);

    // 2. Verify email
    const verifyToken = extractToken(emailAdapter.sent[0]?.text ?? '');
    const verifyRes = await app.request('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: verifyToken }),
    });
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as { user: { emailVerified: boolean } };
    expect(verifyBody.user.emailVerified).toBe(true);

    // Reused verification token fails
    const reuseRes = await app.request('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: verifyToken }),
    });
    expect(reuseRes.status).toBe(401);

    // 3. Sign in
    const signInRes = await app.request('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'correct-horse-battery',
      }),
    });
    expect(signInRes.status).toBe(200);
    const setCookie = signInRes.headers.get('set-cookie');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    const cookie = extractCookie(setCookie);

    // 4. Get session
    const sessionRes = await app.request('/api/auth/session', {
      headers: { cookie },
    });
    expect(sessionRes.status).toBe(200);

    // 5. Sign out invalidates session
    const signOutRes = await app.request('/api/auth/sign-out', {
      method: 'POST',
      headers: { cookie },
    });
    expect(signOutRes.status).toBe(200);

    const afterSignOutRes = await app.request('/api/auth/session', {
      headers: { cookie },
    });
    expect(afterSignOutRes.status).toBe(401);
  });

  it('rejects wrong password and enforces brute-force lockout', async () => {
    const emailAdapter = new ConsoleEmailAdapter();
    const authService = new InMemoryAuthService({ emailAdapter, maxLoginAttempts: 3 });
    const app = createApp({ authService });

    await app.request('/api/auth/sign-up', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'bob@example.com',
        password: 'super-secret-password',
        name: 'Bob',
      }),
    });

    for (let i = 0; i < 2; i++) {
      const res = await app.request('/api/auth/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'bob@example.com', password: 'wrong-password' }),
      });
      expect(res.status).toBe(401);
    }

    const lockedRes = await app.request('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'bob@example.com', password: 'wrong-password' }),
    });
    expect(lockedRes.status).toBe(429);
  });

  it('supports password reset and rejects expired or reused reset tokens', async () => {
    let currentTime = 1_000_000;
    const emailAdapter = new ConsoleEmailAdapter();
    const authService = new InMemoryAuthService({
      emailAdapter,
      now: () => currentTime,
      tokenTtlMs: 1_000,
    });
    const app = createApp({ authService });

    await app.request('/api/auth/sign-up', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'carol@example.com',
        password: 'old-password-123',
        name: 'Carol',
      }),
    });

    await app.request('/api/auth/request-reset', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'carol@example.com' }),
    });

    const resetToken = extractToken(emailAdapter.sent[1]?.text ?? '');

    // Expired token
    currentTime += 2_000;
    const expiredRes = await app.request('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: resetToken, newPassword: 'new-password-123' }),
    });
    expect(expiredRes.status).toBe(401);

    // Fresh token succeeds once, then fails on reuse
    await app.request('/api/auth/request-reset', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'carol@example.com' }),
    });
    const freshToken = extractToken(emailAdapter.sent[2]?.text ?? '');

    const okRes = await app.request('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: freshToken, newPassword: 'new-password-123' }),
    });
    expect(okRes.status).toBe(200);

    const reuseRes = await app.request('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: freshToken, newPassword: 'another-password' }),
    });
    expect(reuseRes.status).toBe(401);

    // Sign in with new password works
    const signInRes = await app.request('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'carol@example.com', password: 'new-password-123' }),
    });
    expect(signInRes.status).toBe(200);
  });
});
