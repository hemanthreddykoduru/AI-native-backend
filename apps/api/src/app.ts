import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { ZodError } from 'zod';
import { AuditService, type AuditRecorder } from '@repo/audit';
import { AppError, type HealthResponse } from '@repo/contracts';
import { InMemoryAuthService, type AuthService } from './auth/auth-service.js';
import { ConsoleEmailAdapter, type EmailAdapter } from './auth/email.js';
import { createAuthRoutes } from './auth/routes.js';
import { createDataApiRoutes } from './data-api/routes.js';
import type { DataApiDeps } from './data-api/context.js';
import { OrgService, type OrgServiceContract } from './orgs/org-service.js';
import { createOrgRoutes } from './orgs/routes.js';

type AppVariables = {
  requestId: string;
};

export interface CreateAppOptions {
  authService?: AuthService;
  orgService?: OrgServiceContract;
  emailAdapter?: EmailAdapter;
  auditService?: AuditRecorder;
  dataApi?: DataApiDeps;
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

  app.use(
    '/api/v1/*',
    cors({
      origin: '*',
      allowHeaders: ['apikey', 'authorization', 'content-type', 'prefer', 'range', 'x-client-info'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'OPTIONS'],
      exposeHeaders: ['content-range'],
      maxAge: 3600,
    }),
  );

  app.get('/health', (c) => {
    const body: HealthResponse = {
      status: 'ok',
      service: 'api',
      timestamp: new Date().toISOString(),
    };
    return c.json(body, 200);
  });

  app.route('/api/auth', createAuthRoutes(authService));
  app.route(
    '/api/orgs',
    createOrgRoutes(authService, orgService, emailAdapter, auditService, options.dataApi),
  );
  if (options.dataApi) {
    app.route('/api/v1', createDataApiRoutes(options.dataApi));
  }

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
      return c.json(
        err.toEnvelope(requestId) as never,
        err.status as 400 | 401 | 403 | 404 | 406 | 409 | 429 | 500,
      );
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
