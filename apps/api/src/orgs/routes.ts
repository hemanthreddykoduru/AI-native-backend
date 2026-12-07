import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AuditService } from '@repo/audit';
import { authz, type Action } from '@repo/authz';
import {
  AcceptInvitationInputSchema,
  AppError,
  CreateOrganizationInputSchema,
  CreateProjectInputSchema,
  InviteMemberInputSchema,
  type AuthUser,
} from '@repo/contracts';
import type { AuthService } from '../auth/auth-service.js';
import type { EmailAdapter } from '../auth/email.js';
import { SESSION_COOKIE_NAME } from '../auth/routes.js';
import type { OrgService } from './org-service.js';
import { z } from 'zod';
import { MigrationPipelineService } from '@repo/db';
import { planSchemaChange, StubModelGateway } from '../ai/model-gateway.js';
import { SitesService } from '../sites/sites-service.js';
import { S3StorageService } from '../storage/s3-service.js';

export function createOrgRoutes(
  authService: AuthService,
  orgService: OrgService,
  emailAdapter: EmailAdapter,
  auditService?: AuditService,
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

  function requireAuthz(userId: string, organizationId: string, action: Action): void {
    const role = orgService.getMembershipRole(userId, organizationId);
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
    const org = orgService.createOrganization(user.id, body);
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
    const organizations = orgService.listOrganizationsForUser(user.id);
    return c.json({ organizations }, 200);
  });

  router.post('/invitations/accept', async (c) => {
    const user = await requireUser(c);
    const body = AcceptInvitationInputSchema.parse(await c.req.json());
    const membership = orgService.acceptInvitation(user.id, user.email, body.token);
    return c.json({ membership }, 200);
  });

  router.get('/:orgId', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    requireAuthz(user.id, orgId, 'org:read');
    const organization = orgService.getOrganization(orgId);
    return c.json({ organization }, 200);
  });

  router.post('/:orgId/projects', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    requireAuthz(user.id, orgId, 'project:create');
    const body = CreateProjectInputSchema.parse(await c.req.json());
    const project = orgService.createProject(orgId, body);
    return c.json({ project }, 201);
  });

  router.get('/:orgId/projects', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    requireAuthz(user.id, orgId, 'project:read');
    const projects = orgService.listProjects(orgId);
    return c.json({ projects }, 200);
  });

  router.post('/:orgId/invitations', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    requireAuthz(user.id, orgId, 'member:invite');
    const body = InviteMemberInputSchema.parse(await c.req.json());
    const { invitationId, token } = orgService.inviteMember(orgId, body);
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
    requireAuthz(user.id, orgId, 'member:remove');
    orgService.removeMember(orgId, targetUserId);
    return c.json({ ok: true }, 200);
  });

  router.get('/:orgId/audit', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    requireAuthz(user.id, orgId, 'org:read');
    const events = auditService?.listByOrg(orgId) ?? [];
    return c.json({ events }, 200);
  });

  router.get('/:orgId/projects/:projectId/schema', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    requireAuthz(user.id, orgId, 'project:read');
    return c.json({
      tables: [],
      inspectedAt: new Date().toISOString(),
    });
  });

  const pipeline = new MigrationPipelineService();
  const modelGateway = new StubModelGateway();
  const sitesService = new SitesService();
  const storageService = new S3StorageService();

  router.post('/:orgId/projects/:projectId/sites/deploy', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    requireAuthz(user.id, orgId, 'project:update');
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
    requireAuthz(user.id, orgId, 'project:read');
    return c.json({ deployments: sitesService.listDeployments(projectId) }, 200);
  });

  router.get('/:orgId/projects/:projectId/storage', async (c) => {
    const user = await requireUser(c);
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    requireAuthz(user.id, orgId, 'project:read');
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
    requireAuthz(user.id, orgId, 'project:update');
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
    requireAuthz(user.id, orgId, 'project:update');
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
