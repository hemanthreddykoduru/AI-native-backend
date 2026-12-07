import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryAuthService } from '../auth/auth-service.js';
import { ConsoleEmailAdapter } from '../auth/email.js';
import { OrgService } from './org-service.js';

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0] ?? '';
}

function extractToken(text: string): string {
  return text.split(': ')[1] ?? '';
}

async function signUpAndSignIn(
  app: ReturnType<typeof createApp>,
  email: string,
  name: string,
): Promise<{ cookie: string; userId: string }> {
  const signUpRes = await app.request('/api/auth/sign-up', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password-1234', name }),
  });
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };

  const signInRes = await app.request('/api/auth/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password-1234' }),
  });
  return {
    cookie: extractCookie(signInRes.headers.get('set-cookie')),
    userId: signUpBody.user.id,
  };
}

describe('orgs, projects, RBAC, and invitations', () => {
  it('creates orgs/projects, enforces cross-org denial, and revokes removed member immediately', async () => {
    const emailAdapter = new ConsoleEmailAdapter();
    const authService = new InMemoryAuthService({ emailAdapter });
    const orgService = new OrgService();
    const app = createApp({ authService, orgService, emailAdapter });

    const owner = await signUpAndSignIn(app, 'owner@acme.test', 'Owner');
    const outsider = await signUpAndSignIn(app, 'outsider@other.test', 'Outsider');

    // Create org
    const orgRes = await app.request('/api/orgs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ name: 'Acme', slug: 'acme' }),
    });
    expect(orgRes.status).toBe(201);
    const { organization } = (await orgRes.json()) as { organization: { id: string } };

    // Create project
    const projRes = await app.request(`/api/orgs/${organization.id}/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ name: 'API', slug: 'api' }),
    });
    expect(projRes.status).toBe(201);

    // Cross-org denial
    const crossRes = await app.request(`/api/orgs/${organization.id}/projects`, {
      headers: { cookie: outsider.cookie },
    });
    expect(crossRes.status).toBe(403);

    // Invite outsider as viewer
    const inviteRes = await app.request(`/api/orgs/${organization.id}/invitations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ email: 'outsider@other.test', role: 'viewer' }),
    });
    expect(inviteRes.status).toBe(201);
    const inviteToken = extractToken(emailAdapter.sent.at(-1)?.text ?? '');

    // Accept invitation
    const acceptRes = await app.request('/api/orgs/invitations/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: outsider.cookie },
      body: JSON.stringify({ token: inviteToken }),
    });
    expect(acceptRes.status).toBe(200);

    // Reuse fails
    const reuseRes = await app.request('/api/orgs/invitations/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: outsider.cookie },
      body: JSON.stringify({ token: inviteToken }),
    });
    expect(reuseRes.status).toBe(401);

    // Viewer can read projects, cannot create
    const readRes = await app.request(`/api/orgs/${organization.id}/projects`, {
      headers: { cookie: outsider.cookie },
    });
    expect(readRes.status).toBe(200);

    const createDenied = await app.request(`/api/orgs/${organization.id}/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: outsider.cookie },
      body: JSON.stringify({ name: 'Nope', slug: 'nope' }),
    });
    expect(createDenied.status).toBe(403);

    // Remove member -> loses access immediately
    const removeRes = await app.request(`/api/orgs/${organization.id}/members/${outsider.userId}`, {
      method: 'DELETE',
      headers: { cookie: owner.cookie },
    });
    expect(removeRes.status).toBe(200);

    const afterRemoveRes = await app.request(`/api/orgs/${organization.id}/projects`, {
      headers: { cookie: outsider.cookie },
    });
    expect(afterRemoveRes.status).toBe(403);
  });

  it('rejects expired invitation tokens', async () => {
    let now = 1_000_000;
    const emailAdapter = new ConsoleEmailAdapter();
    const authService = new InMemoryAuthService({ emailAdapter });
    const orgService = new OrgService({ now: () => now, inviteTtlMs: 1_000 });
    const app = createApp({ authService, orgService, emailAdapter });

    const owner = await signUpAndSignIn(app, 'owner2@acme.test', 'Owner2');
    const invitee = await signUpAndSignIn(app, 'invitee@acme.test', 'Invitee');

    const orgRes = await app.request('/api/orgs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ name: 'Acme 2', slug: 'acme-2' }),
    });
    const { organization } = (await orgRes.json()) as { organization: { id: string } };

    await app.request(`/api/orgs/${organization.id}/invitations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ email: 'invitee@acme.test', role: 'developer' }),
    });
    const token = extractToken(emailAdapter.sent.at(-1)?.text ?? '');

    now += 2_000;
    const expiredRes = await app.request('/api/orgs/invitations/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: invitee.cookie },
      body: JSON.stringify({ token }),
    });
    expect(expiredRes.status).toBe(401);
  });
});
