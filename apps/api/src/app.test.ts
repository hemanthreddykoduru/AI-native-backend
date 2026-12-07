import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError, ErrorEnvelopeSchema, HealthResponseSchema } from '@repo/contracts';
import { createApp } from './app.js';

describe('API health and error envelope', () => {
  it('returns 200 OK on GET /health', async () => {
    const app = createApp();
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    const body = HealthResponseSchema.parse(await res.json());
    expect(body.status).toBe('ok');
    expect(body.service).toBe('api');
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('returns NOT_FOUND error envelope for unknown routes', async () => {
    const app = createApp();
    const res = await app.request('/does-not-exist', {
      headers: { 'x-request-id': 'req-not-found' },
    });
    expect(res.status).toBe(404);
    const body = ErrorEnvelopeSchema.parse(await res.json());
    expect(body.code).toBe('NOT_FOUND');
    expect(body.request_id).toBe('req-not-found');
    expect(body.retryable).toBe(false);
  });

  it('returns VALIDATION_ERROR envelope on ZodError', async () => {
    const app = createApp();
    app.get('/test-validation', () => {
      z.object({ name: z.string() }).parse({});
      return new Response('ok');
    });

    const res = await app.request('/test-validation');
    expect(res.status).toBe(400);
    const body = ErrorEnvelopeSchema.parse(await res.json());
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.retryable).toBe(false);
  });

  it('returns UNAUTHORIZED envelope on AppError("UNAUTHORIZED")', async () => {
    const app = createApp();
    app.get('/test-auth', () => {
      throw new AppError('UNAUTHORIZED', 'Authentication required', 'Provide a valid session.');
    });

    const res = await app.request('/test-auth');
    expect(res.status).toBe(401);
    const body = ErrorEnvelopeSchema.parse(await res.json());
    expect(body.code).toBe('UNAUTHORIZED');
    expect(body.retryable).toBe(false);
  });

  it('returns INTERNAL_ERROR envelope on unexpected errors without leaking details', async () => {
    const app = createApp();
    app.get('/test-crash', () => {
      throw new Error('sensitive db connection string leaked');
    });

    const res = await app.request('/test-crash');
    expect(res.status).toBe(500);
    const body = ErrorEnvelopeSchema.parse(await res.json());
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(body.message).not.toContain('sensitive');
    expect(body.retryable).toBe(true);
  });
});
