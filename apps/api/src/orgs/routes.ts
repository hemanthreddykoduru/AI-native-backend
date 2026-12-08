import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AuditRecorder } from '@repo/audit';
import { authz, type Action } from '@repo/authz';
import {
  AcceptInvitationInputSchema,
  AppError,
  CreateOrganizationInputSchema,
  CreateProjectInputSchema,
  InviteMemberInputSchema,
  type AuthUser,
} from '@repo/contracts';
import {
  hashPassword,
  MigrationPipelineService,
  signJwt,
  type ProjectRecord,
} from '@repo/db';
import type { AuthService } from '../auth/auth-service.js';
import type { EmailAdapter } from '../auth/email.js';
import { SESSION_COOKIE_NAME } from '../auth/routes.js';
import type { OrgServiceContract } from './org-service.js';
import { z } from 'zod';
import { planSchemaChange, StubModelGateway } from '../ai/model-gateway.js';
import { SitesService } from '../sites/sites-service.js';
import { S3StorageService } from '../storage/s3-service.js';
import { contentTypeFor } from '../storage/local-storage.js';
import type { DataApiDeps } from '../data-api/context.js';

const MAX_OBJECT_BYTES = 25 * 1024 * 1024;

function keyAfter(c: Context, marker: string): string {
  const path = new URL(c.req.url).pathname;
  const index = path.indexOf(marker);
  return index < 0 ? '' : decodeURIComponent(path.slice(index + marker.length));
}

export function createOrgRoutes(
  authService: AuthService,
  orgService: OrgServiceContract,
  emailAdapter: EmailAdapter,
  auditService?: AuditRecorder,
  dataApi?: DataApiDeps,
): Hono {
  const router = new Hono();

  async function requireUser(c: { req: { raw: Request } }): Promise<AuthUser> {
    const sessionId = getCookie(c as Parameters<typeof getCookie>[0], SESSION_COOKIE_NAME);
    if (!sessionId) {
      throw new AppError('UNAUTHORIZED', 'Authentication required.', 'Sign in to continue.');
    }
    const session = await authService.getSession(sessionId);
    if (!session) {
      throw new AppError('UNAUTHORIZED', 'Session expired or invalid.', 'Sign in again.');
    }
    return session.user;
  }

  async function requireAuthz(
    userId: string,
    organizationId: string,
    action: Action,
  ): Promise<void> {
    const role = await orgService.getMembershipRole(userId, organizationId);
    if (!authz.can({ userId, organizationId, role }, action, { organizationId })) {
      throw new AppError(
        'FORBIDDEN',
        'You do not have permission to perform this action.',
        'Contact an organization owner or admin.',
      );
    }
  }

  router.post('/', async (c) => {
    const user = await requireUser(c);
    const body = CreateOrganizationInputSchema.parse(await c.req.json());
    const org = await orgService.createOrganization(user.id, body);
    await auditService?.append({
      organizationId: org.id,
      actorId: user.id,
      action: 'org.created',
      resourceType: 'organization',
      resourceId: org.id,
      metadata: { slug: org.slug },
    });
    return c.json({ organization: org }, 201);
  });

  router.get('/', async (c) => {
    const user = await requireUser(c);
    const organizations = await orgService.listOrganizationsForUser(user.id);
    return c.json({ organizations }, 200);
  });

  router.post('/invitations/accept', async (c) => {
    const user = await requireUser(c);
    const body = AcceptInvitationInputSchema.parse(await c.req.json());
    const membership = await orgService.acceptInvitation(user.id, user.email, body.token);
    return c.json({ membership }, 200);
  });

  router.get('/:orgId', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'org:read');
    const organization = await orgService.getOrganization(orgId);
    return c.json({ organization }, 200);
  });

  router.post('/:orgId/projects', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'project:create');
    const body = CreateProjectInputSchema.parse(await c.req.json());
    const project = await orgService.createProject(orgId, body);
    return c.json({ project }, 201);
  });

  router.get('/:orgId/projects', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'project:read');
    const projects = await orgService.listProjects(orgId);
    return c.json({ projects }, 200);
  });

  router.get('/:orgId/projects/:projectId/keys', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    await requireAuthz(user.id, orgId, 'project:read');
    const keys = (await orgService.getProjectKeys?.(orgId, projectId)) ?? null;
    if (!keys) {
      throw new AppError('NOT_FOUND', 'Project not found.', 'Check the project ID.');
    }
    const role = await orgService.getMembershipRole(user.id, orgId);
    const includeServiceKey = role === 'owner' || role === 'admin';
    return c.json(
      {
        ref: keys.ref,
        apiUrl: keys.apiUrl,
        anonKey: keys.anonKey,
        ...(includeServiceKey ? { serviceKey: keys.serviceKey } : {}),
      },
      200,
    );
  });

  router.post('/:orgId/invitations', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'member:invite');
    const body = InviteMemberInputSchema.parse(await c.req.json());
    const { invitationId, token } = await orgService.inviteMember(orgId, body);
    await emailAdapter.send({
      to: body.email,
      subject: 'Organization invitation',
      text: `Invitation token: ${token}`,
    });
    return c.json({ invitationId }, 201);
  });

  router.delete('/:orgId/members/:userId', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const targetUserId = c.req.param('userId');
    await requireAuthz(user.id, orgId, 'member:remove');
    await orgService.removeMember(orgId, targetUserId);
    return c.json({ ok: true }, 200);
  });

  router.get('/:orgId/audit', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'org:read');
    const events = (await auditService?.listByOrg(orgId)) ?? [];
    return c.json({ events }, 200);
  });

  router.get('/:orgId/projects/:projectId/schema', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    await requireAuthz(user.id, orgId, 'project:read');
    const schema = (await orgService.getProjectSchema?.(orgId, projectId)) ?? {
      tables: [],
      inspectedAt: new Date().toISOString(),
    };
    return c.json(schema, 200);
  });

  async function requireProject(
    userId: string,
    orgId: string,
    projectId: string,
    action: Action,
  ): Promise<ProjectRecord> {
    await requireAuthz(userId, orgId, action);
    if (!dataApi) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Project data plane is not configured.',
        'Set DATABASE_URL or restart the API with the embedded engine.',
      );
    }
    const project = await dataApi.controlPlane.getProjectForOrg(orgId, projectId);
    if (!project) {
      throw new AppError('NOT_FOUND', 'Project not found.', 'Check the project ID.');
    }
    return project;
  }

  router.get('/:orgId/projects/:projectId/auth/settings', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireProject(user.id, orgId, c.req.param('projectId'), 'project:read');
    const mailerAutoconfirm = process.env['BAAS_AUTH_AUTOCONFIRM'] !== 'false';
    return c.json(
      {
        external: { email: true, phone: false, anonymous: false, saml: false },
        disable_signup: false,
        mailer_autoconfirm: mailerAutoconfirm,
        jwt_expiry: 3600,
        refresh_token_rotation: true,
      },
      200,
    );
  });

  router.get('/:orgId/members', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'org:read');
    const members = (await orgService.listMembers?.(orgId)) ?? [];
    return c.json({ members }, 200);
  });

  router.get('/:orgId/projects/:projectId/users', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:read',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    const engine = await dataApi.runtime.engineFor(project);
    const rows = await engine.query(
      `SELECT id, email, created_at, email_confirmed_at
       FROM auth.users ORDER BY created_at DESC LIMIT 200`,
    );
    return c.json(
      {
        users: rows.map((row) => ({
          id: String(row['id']),
          email: String(row['email']),
          createdAt: row['created_at'] ?? null,
          confirmedAt: row['email_confirmed_at'] ?? null,
        })),
      },
      200,
    );
  });

  router.post('/:orgId/projects/:projectId/users', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:update',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    const body = z
      .object({ email: z.string().email(), password: z.string().min(8).max(128) })
      .parse(await c.req.json());
    const engine = await dataApi.runtime.engineFor(project);
    try {
      const rows = await engine.query(
        `INSERT INTO auth.users (email, encrypted_password)
         VALUES ($1, $2) RETURNING id, email, created_at, email_confirmed_at`,
        [body.email.trim().toLowerCase(), await hashPassword(body.password)],
      );
      const row = rows[0];
      if (!row) throw new AppError('INTERNAL_ERROR', 'Could not create user.', 'Retry.');
      return c.json(
        {
          user: {
            id: String(row['id']),
            email: String(row['email']),
            createdAt: row['created_at'] ?? null,
            confirmedAt: row['email_confirmed_at'] ?? null,
          },
        },
        201,
      );
    } catch (err) {
      if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505') {
        throw new AppError('CONFLICT', 'A user with this email already exists.', 'Use another email.');
      }
      throw err;
    }
  });

  router.delete('/:orgId/projects/:projectId/users/:userId', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:update',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    const engine = await dataApi.runtime.engineFor(project);
    const rows = await engine.query('DELETE FROM auth.users WHERE id = $1 RETURNING id', [
      c.req.param('userId'),
    ]);
    if (rows.length === 0) {
      throw new AppError('NOT_FOUND', 'User not found.', 'Check the user ID.');
    }
    return c.json({ ok: true }, 200);
  });

  router.get('/:orgId/projects/:projectId/storage/buckets', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:read',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    return c.json({ buckets: await dataApi.storage.listBuckets(project.ref) }, 200);
  });

  router.post('/:orgId/projects/:projectId/storage/buckets', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:update',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    const body = z.object({ name: z.string().min(1).max(63) }).parse(await c.req.json());
    return c.json({ bucket: await dataApi.storage.createBucket(project.ref, body.name) }, 201);
  });

  router.delete('/:orgId/projects/:projectId/storage/buckets/:bucket', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:update',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    await dataApi.storage.removeBucket(project.ref, c.req.param('bucket'));
    return c.json({ ok: true }, 200);
  });

  router.get('/:orgId/projects/:projectId/storage/buckets/:bucket/objects', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:read',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    const prefix = new URL(c.req.url).searchParams.get('prefix') ?? '';
    return c.json(
      {
        objects: await dataApi.storage.list(
          project.ref,
          c.req.param('bucket'),
          prefix,
          200,
          0,
        ),
      },
      200,
    );
  });

  router.put(
    '/:orgId/projects/:projectId/storage/buckets/:bucket/objects/*',
    async (c) => {
      const user = await requireUser(c);
      const orgId = c.req.param('orgId');
      const project = await requireProject(
        user.id,
        orgId,
        c.req.param('projectId'),
        'project:update',
      );
      if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
      const bucket = c.req.param('bucket');
      const key = keyAfter(c, `/storage/buckets/${bucket}/objects/`);
      if (!key) throw new AppError('VALIDATION_ERROR', 'Missing object key.', 'Choose a file.');
      const data = await c.req.arrayBuffer();
      if (data.byteLength === 0) {
        throw new AppError('VALIDATION_ERROR', 'Empty file.', 'Choose a non-empty file.');
      }
      if (data.byteLength > MAX_OBJECT_BYTES) {
        throw new AppError('VALIDATION_ERROR', 'File too large.', 'Upload at most 25 MiB.');
      }
      const stored = await dataApi.storage.put(
        project.ref,
        bucket,
        key,
        new Uint8Array(data),
      );
      return c.json({ key: stored.key, size: stored.size }, 201);
    },
  );

  router.get('/:orgId/projects/:projectId/storage/buckets/:bucket/objects/*', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const project = await requireProject(
      user.id,
      orgId,
      c.req.param('projectId'),
      'project:read',
    );
    if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/buckets/${bucket}/objects/`);
    const data = await dataApi.storage.get(project.ref, bucket, key);
    if (!data) throw new AppError('NOT_FOUND', 'Object not found.', 'Check the object key.');
    const body = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    return c.body(body, 200, {
      'content-type': contentTypeFor(key),
      'content-length': String(data.byteLength),
    });
  });

  router.delete(
    '/:orgId/projects/:projectId/storage/buckets/:bucket/objects/*',
    async (c) => {
      const user = await requireUser(c);
      const orgId = c.req.param('orgId');
      const project = await requireProject(
        user.id,
        orgId,
        c.req.param('projectId'),
        'project:update',
      );
      if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
      const bucket = c.req.param('bucket');
      const key = keyAfter(c, `/storage/buckets/${bucket}/objects/`);
      const deleted = await dataApi.storage.delete(project.ref, bucket, key);
      if (!deleted) throw new AppError('NOT_FOUND', 'Object not found.', 'Check the object key.');
      return c.json({ ok: true }, 200);
    },
  );

  router.post(
    '/:orgId/projects/:projectId/storage/buckets/:bucket/sign/*',
    async (c) => {
      const user = await requireUser(c);
      const orgId = c.req.param('orgId');
      const project = await requireProject(
        user.id,
        orgId,
        c.req.param('projectId'),
        'project:read',
      );
      if (!dataApi) throw new AppError('INTERNAL_ERROR', 'Data plane unavailable.', 'Retry.');
      const bucket = c.req.param('bucket');
      const key = keyAfter(c, `/storage/buckets/${bucket}/sign/`);
      const body = z
        .object({ expiresIn: z.number().int().min(1).max(604_800).default(300) })
        .parse(await c.req.json().catch(() => ({})));
      const token = signJwt(
        { purpose: 'storage', ref: project.ref, bucket, key },
        project.jwtSecret,
        body.expiresIn,
      );
      return c.json(
        {
          signedURL: `/api/v1/${project.ref}/storage/v1/object/sign/${bucket}/${key}?token=${token}`,
        },
        200,
      );
    },
  );

  const pipeline = new MigrationPipelineService();
  const modelGateway = new StubModelGateway();
  const sitesService = new SitesService();
  const storageService = new S3StorageService();

  router.post('/:orgId/projects/:projectId/sites/deploy', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    await requireAuthz(user.id, orgId, 'project:update');
    const body = z
      .object({
        repoUrl: z.string().url(),
        branch: z.string().min(1).default('main'),
        subdomain: z.string().min(2).max(63),
        sourceSample: z.string().optional(),
      })
      .parse(await c.req.json());

    const deployment = sitesService.deploySite({
      projectId,
      repoUrl: body.repoUrl,
      branch: body.branch,
      subdomain: body.subdomain,
      ...(body.sourceSample ? { sourceSample: body.sourceSample } : {}),
    });

    await auditService?.append({
      organizationId: orgId,
      actorId: user.id,
      action: deployment.status === 'blocked' ? 'site.deploy_blocked' : 'site.deployed',
      resourceType: 'site_deployment',
      resourceId: deployment.id,
      metadata: { subdomain: deployment.subdomain, findings: deployment.findings.length },
    });

    return c.json({ deployment }, deployment.status === 'blocked' ? 422 : 201);
  });

  router.get('/:orgId/projects/:projectId/sites', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    await requireAuthz(user.id, orgId, 'project:read');
    return c.json({ deployments: sitesService.listDeployments(projectId) }, 200);
  });

  router.get('/:orgId/projects/:projectId/storage', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    await requireAuthz(user.id, orgId, 'project:read');
    const objects = await storageService.listObjects(`${orgId}/${projectId}/`);
    return c.json(
      { bucket: storageService.bucket, region: storageService.region, objects },
      200,
    );
  });

  router.post('/:orgId/projects/:projectId/ai/propose', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    await requireAuthz(user.id, orgId, 'project:update');
    const body = z.object({ prompt: z.string().min(1) }).parse(await c.req.json());
    const planned = await planSchemaChange(modelGateway, {
      prompt: body.prompt,
      schemaSummary: '',
    });
    const plan = pipeline.createChangePlan({
      projectId,
      environment: 'preview',
      sql: planned.proposal.sql,
    });
    pipeline.markPreviewPassed(plan.id);
    const approval = pipeline.approveChange({ changeId: plan.id, approverId: user.id });
    return c.json({ plan, approvalId: approval.id }, 201);
  });

  router.post('/:orgId/projects/:projectId/ai/apply', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    await requireAuthz(user.id, orgId, 'project:update');
    const body = z
      .object({ changeId: z.string().min(1), approvalId: z.string().min(1), sql: z.string().min(1) })
      .parse(await c.req.json());
    const applied = pipeline.applyChange(body);
    await auditService?.append({
      organizationId: orgId,
      actorId: user.id,
      action: 'migration.applied',
      resourceType: 'change_plan',
      resourceId: applied.id,
      metadata: { payloadSha256: applied.payloadSha256 },
    });
    return c.json({ applied }, 200);
  });

  return router;
}
