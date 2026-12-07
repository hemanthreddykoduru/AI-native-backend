import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { ZodError } from 'zod';
import { AuditService } from '@repo/audit';
import { AppError, type HealthResponse } from '@repo/contracts';
import { InMemoryAuthService, type AuthService } from './auth/auth-service.js';
import { ConsoleEmailAdapter, type EmailAdapter } from './auth/email.js';
import { createAuthRoutes } from './auth/routes.js';
import { OrgService } from './orgs/org-service.js';
import { createOrgRoutes } from './orgs/routes.js';

type AppVariables = {
  requestId: string;
};

export interface CreateAppOptions {
  authService?: AuthService;
  orgService?: OrgService;
  emailAdapter?: EmailAdapter;
  auditService?: AuditService;
}

export function createApp(options: CreateAppOptions = {}): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();
  const emailAdapter = options.emailAdapter ?? new ConsoleEmailAdapter();
  const authService = options.authService ?? new InMemoryAuthService({ emailAdapter });
  const orgService = options.orgService ?? new OrgService();
  const auditService = options.auditService ?? new AuditService();

  app.use('*', async (c, next) => {
    const requestId = c.req.header('x-request-id') ?? randomUUID();
    c.set('requestId', requestId);
    c.header('x-request-id', requestId);
    await next();
  });

  app.get('/health', (c) => {
    const body: HealthResponse = {
      status: 'ok',
      service: 'api',
      timestamp: new Date().toISOString(),
    };
    return c.json(body, 200);
  });

  app.route('/api/auth', createAuthRoutes(authService));
  app.route('/api/orgs', createOrgRoutes(authService, orgService, emailAdapter, auditService));

  app.notFound((c) => {
    const requestId = c.get('requestId');
    const err = new AppError(
      'NOT_FOUND',
      `Route ${c.req.method} ${c.req.path} not found`,
      'Check the request method and path.',
    );
    return c.json(err.toEnvelope(requestId), 404);
  });

  app.onError((err: Error, c: Context<{ Variables: AppVariables }>) => {
    const requestId = c.get('requestId');

    if (err instanceof AppError) {
      return c.json(err.toEnvelope(requestId), err.status as 400 | 401 | 403 | 404 | 409 | 429 | 500);
    }

    if (err instanceof ZodError) {
      const validationErr = new AppError(
        'VALIDATION_ERROR',
        err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '),
        'Fix the invalid fields and retry the request.',
      );
      return c.json(validationErr.toEnvelope(requestId), 400);
    }

    const internalErr = new AppError(
      'INTERNAL_ERROR',
      'An unexpected error occurred.',
      'Retry the request. If it persists, contact support with the request_id.',
    );
    return c.json(internalErr.toEnvelope(requestId), 500);
  });

  return app;
}
