import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

function extractCookie(setCookieHeader: string | null): string {
  return setCookieHeader?.split(';')[0] ?? '';
}

describe('AI change workflow (T14 vertical slice)', () => {
  it('proposes, validates on preview, approves, applies, and records audit event', async () => {
    const app = createApp();

    await app.request('/api/auth/sign-up', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dev@acme.test', password: 'password-1234', name: 'Dev' }),
    });
    const signInRes = await app.request('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dev@acme.test', password: 'password-1234' }),
    });
    const cookie = extractCookie(signInRes.headers.get('set-cookie'));

    const orgRes = await app.request('/api/orgs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Acme', slug: 'acme-ai' }),
    });
    const { organization } = (await orgRes.json()) as { organization: { id: string } };

    const projRes = await app.request(`/api/orgs/${organization.id}/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'App', slug: 'app' }),
    });
    const { project } = (await projRes.json()) as { project: { id: string } };

    const proposeRes = await app.request(
      `/api/orgs/${organization.id}/projects/${project.id}/ai/propose`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ prompt: 'Create a notes table' }),
      },
    );
    expect(proposeRes.status).toBe(201);
    const { plan, approvalId } = (await proposeRes.json()) as {
      plan: { id: string; sql: string };
      approvalId: string;
    };

    const applyRes = await app.request(
      `/api/orgs/${organization.id}/projects/${project.id}/ai/apply`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ changeId: plan.id, approvalId, sql: plan.sql }),
      },
    );
    expect(applyRes.status).toBe(200);

    const auditRes = await app.request(`/api/orgs/${organization.id}/audit`, {
      headers: { cookie },
    });
    const { events } = (await auditRes.json()) as { events: Array<{ action: string }> };
    expect(events.some((e) => e.action === 'migration.applied')).toBe(true);
  });
});
