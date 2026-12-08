import { randomBytes } from 'node:crypto';
import { AppError, type Role } from '@repo/contracts';
import {
  buildSchemaFromRows,
  ControlPlane,
  createProjectCredentials,
  ProjectRuntime,
  tokenHash,
  type ProjectRecord,
  type RawColumnRow,
  type RawTableRow,
} from '@repo/db';
import type {
  Membership,
  Organization,
  OrgMember,
  OrgServiceContract,
  Project,
  ProjectKeys,
  ProjectSchema,
} from './org-service.js';

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === '23505'
  );
}

function toProject(project: ProjectRecord): Project {
  return {
    id: project.id,
    organizationId: project.organizationId,
    name: project.name,
    slug: project.slug,
    ref: project.ref,
  };
}

export class PostgresOrgService implements OrgServiceContract {
  constructor(
    private readonly controlPlane: ControlPlane,
    private readonly runtime?: ProjectRuntime,
  ) {}

  public getMembershipRole(userId: string, organizationId: string): Promise<Role | null> {
    return this.controlPlane.getMembershipRole(userId, organizationId);
  }

  public async createOrganization(
    userId: string,
    input: { name: string; slug: string },
  ): Promise<Organization> {
    try {
      return await this.controlPlane.createOrganization(userId, input);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new AppError('CONFLICT', 'Organization slug already exists.', 'Choose another slug.');
      }
      throw err;
    }
  }

  public listOrganizationsForUser(userId: string): Promise<Organization[]> {
    return this.controlPlane.listOrganizationsForUser(userId);
  }

  public async getOrganization(organizationId: string): Promise<Organization> {
    const org = await this.controlPlane.getOrganization(organizationId);
    if (!org) {
      throw new AppError('NOT_FOUND', 'Organization not found.', 'Check the organization ID.');
    }
    return org;
  }

  public async createProject(
    organizationId: string,
    input: { name: string; slug: string },
  ): Promise<Project> {
    await this.getOrganization(organizationId);
    const credentials = createProjectCredentials();
    try {
      const project = await this.controlPlane.createProject({
        organizationId,
        name: input.name,
        slug: input.slug,
        ...credentials,
      });
      return toProject(project);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new AppError('CONFLICT', 'Project slug already exists.', 'Choose another slug.');
      }
      throw err;
    }
  }

  public async listProjects(organizationId: string): Promise<Project[]> {
    await this.getOrganization(organizationId);
    const projects = await this.controlPlane.listProjects(organizationId);
    return projects.map(toProject);
  }

  public async inviteMember(
    organizationId: string,
    input: { email: string; role: Exclude<Role, 'owner'> },
  ): Promise<{ invitationId: string; token: string }> {
    await this.getOrganization(organizationId);
    const token = randomBytes(32).toString('hex');
    const invitationId = await this.controlPlane.createInvitation({
      organizationId,
      email: input.email.trim().toLowerCase(),
      role: input.role,
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    return { invitationId, token };
  }

  public async acceptInvitation(
    userId: string,
    userEmail: string,
    token: string,
  ): Promise<Membership> {
    try {
      return await this.controlPlane.acceptInvitation({
        tokenHash: tokenHash(token),
        email: userEmail,
        userId,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'ControlPlaneError') {
        if (err.message === 'INVITATION_EMAIL_MISMATCH') {
          throw new AppError(
            'FORBIDDEN',
            'Invitation is for a different email address.',
            'Sign in with the invited email address.',
          );
        }
        throw new AppError(
          'UNAUTHORIZED',
          'Invalid or expired invitation token.',
          'Request a new invitation.',
        );
      }
      throw err;
    }
  }

  public listMembers(organizationId: string): Promise<OrgMember[]> {
    return this.controlPlane.listMembers(organizationId);
  }

  public async removeMember(organizationId: string, targetUserId: string): Promise<void> {
    try {
      await this.controlPlane.removeMember(organizationId, targetUserId);
    } catch (err) {
      if (err instanceof Error && err.name === 'ControlPlaneError') {
        if (err.message === 'OWNER_IMMUTABLE') {
          throw new AppError(
            'FORBIDDEN',
            'Cannot remove the organization owner.',
            'Transfer ownership before removing this member.',
          );
        }
        throw new AppError('NOT_FOUND', 'Membership not found.', 'Check the user ID.');
      }
      throw err;
    }
  }

  public async getProjectKeys(
    organizationId: string,
    projectId: string,
  ): Promise<ProjectKeys | null> {
    const project = await this.controlPlane.getProjectForOrg(organizationId, projectId);
    if (!project) return null;
    return {
      ref: project.ref,
      apiUrl: `/api/v1/${project.ref}`,
      anonKey: project.anonKey,
      serviceKey: project.serviceKey,
    };
  }

  public async getProjectSchema(
    organizationId: string,
    projectId: string,
  ): Promise<ProjectSchema | null> {
    if (!this.runtime) return null;
    const project = await this.controlPlane.getProjectForOrg(organizationId, projectId);
    if (!project) return null;
    const engine = await this.runtime.engineFor(project);

    const tableRows = await engine.query(
      `SELECT schemaname AS table_schema, tablename AS table_name, rowsecurity AS rls_enabled
       FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    const columnRows = await engine.query(
      `SELECT c.table_schema, c.table_name, c.column_name, c.data_type, c.is_nullable,
              c.column_default,
              EXISTS (
                SELECT 1 FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                  ON tc.constraint_name = kcu.constraint_name
                 AND tc.table_schema = kcu.table_schema
                WHERE tc.constraint_type = 'PRIMARY KEY'
                  AND tc.table_schema = c.table_schema
                  AND tc.table_name = c.table_name
                  AND kcu.column_name = c.column_name
              ) AS is_primary_key
       FROM information_schema.columns c
       WHERE c.table_schema = 'public'
       ORDER BY c.table_name, c.ordinal_position`,
    );

    const policyRows = await engine.query(
      `SELECT schemaname, tablename, policyname, cmd, roles
       FROM pg_policies WHERE schemaname = 'public'
       ORDER BY tablename, policyname`,
    );
    const extensionRows = await engine.query(
      `SELECT e.extname AS name, n.nspname AS schema, e.extversion AS version
       FROM pg_extension e
       JOIN pg_namespace n ON n.oid = e.extnamespace
       ORDER BY e.extname`,
    );

    const tables: RawTableRow[] = tableRows.map((row) => ({
      table_schema: String(row['table_schema']),
      table_name: String(row['table_name']),
      rls_enabled: row['rls_enabled'] === true,
    }));
    const columns: RawColumnRow[] = columnRows.map((row) => ({
      table_schema: String(row['table_schema']),
      table_name: String(row['table_name']),
      column_name: String(row['column_name']),
      data_type: String(row['data_type']),
      is_nullable: String(row['is_nullable']),
      column_default:
        typeof row['column_default'] === 'string' ? row['column_default'] : null,
      is_primary_key: row['is_primary_key'] === true,
    }));

    return {
      ...buildSchemaFromRows(tables, columns),
      policies: policyRows.map((row) => {
        const rawRoles = row['roles'];
        const roles = Array.isArray(rawRoles)
          ? rawRoles.map(String)
          : typeof rawRoles === 'string'
            ? rawRoles.replace(/^\{|\}$/g, '').split(',').filter(Boolean)
            : ['public'];
        return {
          schema: String(row['schemaname']),
          table: String(row['tablename']),
          name: String(row['policyname']),
          command: String(row['cmd']),
          roles,
        };
      }),
      extensions: extensionRows.map((row) => ({
        name: String(row['name']),
        schema: String(row['schema']),
        version: String(row['version']),
      })),
    };
  }
}
