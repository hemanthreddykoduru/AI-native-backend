import { createHash, randomUUID } from 'node:crypto';
import {
  computeRowHash,
  redactMetadata,
  type AuditEventInput,
  type AuditEventRecord,
} from '@repo/audit';
import type { DbEngine, DbRow } from './engine.js';

export const GENESIS_HASH = '0'.repeat(64);

export type Role = 'owner' | 'admin' | 'developer' | 'viewer';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  passwordHash: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
}

export interface ProjectRecord {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  ref: string;
  jwtSecret: string;
  anonKey: string;
  serviceKey: string;
}

export interface InvitationRecord {
  id: string;
  organizationId: string;
  email: string;
  role: Exclude<Role, 'owner'>;
  expiresAt: number;
  used: boolean;
}

export class ControlPlaneError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = 'ControlPlaneError';
  }
}

function str(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  return '';
}

function bool(value: unknown): boolean {
  return value === true || value === 't' || value === 1;
}

function mapUser(row: DbRow): UserRecord {
  return {
    id: str(row['id']),
    email: str(row['email']),
    name: str(row['name']),
    emailVerified: bool(row['email_verified']),
    passwordHash: str(row['password_hash']),
  };
}

function mapOrganization(row: DbRow): OrganizationRecord {
  return { id: str(row['id']), name: str(row['name']), slug: str(row['slug']) };
}

function mapProject(row: DbRow): ProjectRecord {
  return {
    id: str(row['id']),
    organizationId: str(row['organization_id']),
    name: str(row['name']),
    slug: str(row['slug']),
    ref: str(row['ref']),
    jwtSecret: str(row['jwt_secret']),
    anonKey: str(row['anon_key']),
    serviceKey: str(row['service_key']),
  };
}

function metadataOf(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function mapAudit(row: DbRow): AuditEventRecord {
  const createdAt =
    row['created_at'] instanceof Date
      ? row['created_at'].toISOString()
      : str(row['created_at'] ?? new Date().toISOString());
  return {
    id: str(row['id']),
    organizationId: str(row['organization_id']),
    actorId: row['actor_id'] === null || row['actor_id'] === undefined ? null : str(row['actor_id']),
    action: str(row['action']),
    resourceType: str(row['resource_type']),
    resourceId: str(row['resource_id']),
    metadata: metadataOf(row['metadata']),
    prevHash: str(row['prev_hash']),
    rowHash: str(row['row_hash']),
    createdAt,
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function tokenHash(token: string): string {
  return hashToken(token);
}

export class ControlPlane {
  constructor(private readonly engine: DbEngine) {}

  public get db(): DbEngine {
    return this.engine;
  }

  // --- users -------------------------------------------------------------

  public async findUserByEmail(email: string): Promise<UserRecord | null> {
    const rows = await this.engine.query(
      'SELECT id, email, name, email_verified, password_hash FROM users WHERE email = $1 LIMIT 1',
      [email],
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  public async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await this.engine.query(
      'SELECT id, email, name, email_verified, password_hash FROM users WHERE id = $1 LIMIT 1',
      [id],
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  public async createUser(input: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<UserRecord> {
    const rows = await this.engine.query(
      `INSERT INTO users (id, email, name, password_hash, email_verified)
       VALUES ($1, $2, $3, $4, false)
       RETURNING id, email, name, email_verified, password_hash`,
      [randomUUID(), input.email, input.name, input.passwordHash],
    );
    const row = rows[0];
    if (!row) throw new ControlPlaneError('USER_INSERT_FAILED');
    return mapUser(row);
  }

  public async markEmailVerified(userId: string): Promise<UserRecord | null> {
    const rows = await this.engine.query(
      `UPDATE users SET email_verified = true, updated_at = now()
       WHERE id = $1
       RETURNING id, email, name, email_verified, password_hash`,
      [userId],
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  public async updatePassword(userId: string, passwordHash: string): Promise<void> {
    await this.engine.query(
      'UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1',
      [userId, passwordHash],
    );
  }

  // --- sessions ----------------------------------------------------------

  public async createSession(input: {
    id: string;
    userId: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.engine.query(
      'INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)',
      [input.id, input.userId, input.expiresAt],
    );
  }

  public async getSession(
    sessionId: string,
  ): Promise<{ user: UserRecord; session: SessionRecord } | null> {
    const rows = await this.engine.query(
      `SELECT s.id AS session_id, s.user_id, s.expires_at,
              u.id, u.email, u.name, u.email_verified, u.password_hash
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.expires_at > now()
       LIMIT 1`,
      [sessionId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      user: mapUser(row),
      session: {
        id: str(row['session_id']),
        userId: str(row['user_id']),
        expiresAt:
          row['expires_at'] instanceof Date ? row['expires_at'] : new Date(str(row['expires_at'])),
      },
    };
  }

  public async deleteSession(sessionId: string): Promise<void> {
    await this.engine.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
  }

  // --- one-time tokens ---------------------------------------------------

  public async createAuthToken(input: {
    tokenHash: string;
    userId: string;
    kind: 'verify' | 'reset';
    expiresAt: Date;
  }): Promise<void> {
    await this.engine.query(
      `INSERT INTO auth_tokens (token_hash, user_id, kind, expires_at, used)
       VALUES ($1, $2, $3, $4, false)
       ON CONFLICT (token_hash) DO NOTHING`,
      [input.tokenHash, input.userId, input.kind, input.expiresAt],
    );
  }

  public async consumeAuthToken(
    tokenHash: string,
    kind: 'verify' | 'reset',
  ): Promise<string | null> {
    const rows = await this.engine.query(
      `UPDATE auth_tokens SET used = true
       WHERE token_hash = $1 AND kind = $2 AND used = false AND expires_at > now()
       RETURNING user_id`,
      [tokenHash, kind],
    );
    const row = rows[0];
    return row ? str(row['user_id']) : null;
  }

  // --- login throttling --------------------------------------------------

  public async getAttempt(key: string): Promise<{ count: number; lockedUntil: number }> {
    const rows = await this.engine.query(
      'SELECT count, locked_until FROM login_attempts WHERE key = $1',
      [key],
    );
    const row = rows[0];
    if (!row) return { count: 0, lockedUntil: 0 };
    const lockedUntil =
      row['locked_until'] instanceof Date ? row['locked_until'].getTime() : 0;
    return { count: Number(row['count'] ?? 0), lockedUntil };
  }

  public async recordFailedAttempt(
    key: string,
    maxAttempts: number,
    lockoutMs: number,
  ): Promise<{ count: number; locked: boolean }> {
    const rows = await this.engine.query(
      `INSERT INTO login_attempts (key, count, locked_until) VALUES ($1, 1, NULL)
       ON CONFLICT (key) DO UPDATE SET
         count = login_attempts.count + 1,
         locked_until = CASE
           WHEN login_attempts.count + 1 >= $2
           THEN now() + make_interval(secs => ($3::double precision / 1000.0))
           ELSE login_attempts.locked_until
         END
       RETURNING count, locked_until`,
      [key, maxAttempts, lockoutMs],
    );
    const row = rows[0];
    const lockedUntil = row?.['locked_until'] instanceof Date ? row['locked_until'] : null;
    return {
      count: Number(row?.['count'] ?? 1),
      locked: lockedUntil !== null && lockedUntil.getTime() > Date.now(),
    };
  }

  public async clearAttempts(key: string): Promise<void> {
    await this.engine.query('DELETE FROM login_attempts WHERE key = $1', [key]);
  }

  // --- organizations, memberships, projects ------------------------------

  public async createOrganization(
    userId: string,
    input: { name: string; slug: string },
  ): Promise<OrganizationRecord> {
    const id = randomUUID();
    await this.engine.transaction(async (tx) => {
      await tx.query('INSERT INTO organizations (id, name, slug) VALUES ($1, $2, $3)', [
        id,
        input.name,
        input.slug,
      ]);
      await tx.query(
        'INSERT INTO memberships (id, organization_id, user_id, role) VALUES ($1, $2, $3, $4)',
        [randomUUID(), id, userId, 'owner'],
      );
    });
    return { id, name: input.name, slug: input.slug };
  }

  public async listOrganizationsForUser(userId: string): Promise<OrganizationRecord[]> {
    const rows = await this.engine.query(
      `SELECT o.id, o.name, o.slug
       FROM organizations o
       JOIN memberships m ON m.organization_id = o.id
       WHERE m.user_id = $1
       ORDER BY o.created_at ASC`,
      [userId],
    );
    return rows.map(mapOrganization);
  }

  public async getOrganization(id: string): Promise<OrganizationRecord | null> {
    const rows = await this.engine.query(
      'SELECT id, name, slug FROM organizations WHERE id = $1',
      [id],
    );
    const row = rows[0];
    return row ? mapOrganization(row) : null;
  }

  public async getMembershipRole(userId: string, organizationId: string): Promise<Role | null> {
    const rows = await this.engine.query(
      'SELECT role FROM memberships WHERE organization_id = $1 AND user_id = $2 LIMIT 1',
      [organizationId, userId],
    );
    const value = rows[0]?.['role'];
    if (value === 'owner' || value === 'admin' || value === 'developer' || value === 'viewer') {
      return value;
    }
    return null;
  }

  public async createProject(input: {
    organizationId: string;
    name: string;
    slug: string;
    ref: string;
    jwtSecret: string;
    anonKey: string;
    serviceKey: string;
  }): Promise<ProjectRecord> {
    const id = randomUUID();
    const rows = await this.engine.query(
      `INSERT INTO projects
         (id, organization_id, name, slug, ref, jwt_secret, anon_key, service_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, organization_id, name, slug, ref, jwt_secret, anon_key, service_key`,
      [
        id,
        input.organizationId,
        input.name,
        input.slug,
        input.ref,
        input.jwtSecret,
        input.anonKey,
        input.serviceKey,
      ],
    );
    const row = rows[0];
    if (!row) throw new ControlPlaneError('PROJECT_INSERT_FAILED');
    return mapProject(row);
  }

  public async listProjects(organizationId: string): Promise<ProjectRecord[]> {
    const rows = await this.engine.query(
      `SELECT id, organization_id, name, slug, ref, jwt_secret, anon_key, service_key
       FROM projects WHERE organization_id = $1 ORDER BY created_at ASC`,
      [organizationId],
    );
    return rows.map(mapProject);
  }

  public async getProjectById(projectId: string): Promise<ProjectRecord | null> {
    const rows = await this.engine.query(
      `SELECT id, organization_id, name, slug, ref, jwt_secret, anon_key, service_key
       FROM projects WHERE id = $1 LIMIT 1`,
      [projectId],
    );
    const row = rows[0];
    return row ? mapProject(row) : null;
  }

  public async getProjectByRef(ref: string): Promise<ProjectRecord | null> {
    const rows = await this.engine.query(
      `SELECT id, organization_id, name, slug, ref, jwt_secret, anon_key, service_key
       FROM projects WHERE ref = $1 LIMIT 1`,
      [ref],
    );
    const row = rows[0];
    return row ? mapProject(row) : null;
  }

  public async getProjectForOrg(
    organizationId: string,
    projectId: string,
  ): Promise<ProjectRecord | null> {
    const project = await this.getProjectById(projectId);
    if (!project || project.organizationId !== organizationId) return null;
    return project;
  }

  // --- invitations -------------------------------------------------------

  public async createInvitation(input: {
    organizationId: string;
    email: string;
    role: Exclude<Role, 'owner'>;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<string> {
    const id = randomUUID();
    await this.engine.query(
      `INSERT INTO invitations (id, organization_id, email, role, token_hash, expires_at, used)
       VALUES ($1, $2, $3, $4, $5, $6, false)`,
      [id, input.organizationId, input.email, input.role, input.tokenHash, input.expiresAt],
    );
    return id;
  }

  public async acceptInvitation(input: {
    tokenHash: string;
    email: string;
    userId: string;
  }): Promise<{ organizationId: string; userId: string; role: Exclude<Role, 'owner'> }> {
    return this.engine.transaction(async (tx) => {
      const rows = await tx.query(
        `SELECT id, organization_id, email, role, expires_at, used
         FROM invitations WHERE token_hash = $1 FOR UPDATE`,
        [input.tokenHash],
      );
      const row = rows[0];
      if (!row) throw new ControlPlaneError('INVALID_INVITATION');
      if (bool(row['used'])) throw new ControlPlaneError('INVALID_INVITATION');
      const expiresAt =
        row['expires_at'] instanceof Date ? row['expires_at'] : new Date(str(row['expires_at']));
      if (expiresAt.getTime() <= Date.now()) throw new ControlPlaneError('INVALID_INVITATION');
      if (str(row['email']).toLowerCase() !== input.email.trim().toLowerCase()) {
        throw new ControlPlaneError('INVITATION_EMAIL_MISMATCH');
      }

      const organizationId = str(row['organization_id']);
      const role = str(row['role']) as Exclude<Role, 'owner'>;
      await tx.query('UPDATE invitations SET used = true WHERE id = $1', [str(row['id'])]);
      await tx.query(
        `INSERT INTO memberships (id, organization_id, user_id, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role, updated_at = now()`,
        [randomUUID(), organizationId, input.userId, role],
      );
      return { organizationId, userId: input.userId, role };
    });
  }

  public async listMembers(organizationId: string): Promise<Array<{ userId: string; email: string; name: string; role: Role }>> {
    const rows = await this.engine.query(
      `SELECT m.user_id, u.email, u.name, m.role
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.organization_id = $1
       ORDER BY m.created_at ASC`,
      [organizationId],
    );
    return rows.map((row) => ({
      userId: str(row['user_id']),
      email: str(row['email']),
      name: str(row['name']),
      role: str(row['role']) as Role,
    }));
  }

  public async removeMember(organizationId: string, targetUserId: string): Promise<void> {
    await this.engine.transaction(async (tx) => {
      const rows = await tx.query(
        'SELECT role FROM memberships WHERE organization_id = $1 AND user_id = $2 FOR UPDATE',
        [organizationId, targetUserId],
      );
      const row = rows[0];
      if (!row) throw new ControlPlaneError('MEMBERSHIP_NOT_FOUND');
      if (str(row['role']) === 'owner') throw new ControlPlaneError('OWNER_IMMUTABLE');
      await tx.query('DELETE FROM memberships WHERE organization_id = $1 AND user_id = $2', [
        organizationId,
        targetUserId,
      ]);
    });
  }

  // --- audit -------------------------------------------------------------

  public async appendAudit(input: AuditEventInput): Promise<AuditEventRecord> {
    return this.engine.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [input.organizationId]);
      const prevRows = await tx.query(
        `SELECT row_hash FROM audit_events
         WHERE organization_id = $1
         ORDER BY created_at DESC, id DESC LIMIT 1`,
        [input.organizationId],
      );
      const prevHash = str(prevRows[0]?.['row_hash'] ?? GENESIS_HASH) || GENESIS_HASH;
      const base = {
        id: randomUUID(),
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: redactMetadata(input.metadata ?? {}),
        createdAt: new Date().toISOString(),
      };
      const rowHash = computeRowHash(prevHash, base);
      await tx.query(
        `INSERT INTO audit_events
           (id, organization_id, actor_id, action, resource_type, resource_id,
            metadata, prev_hash, row_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
        [
          base.id,
          base.organizationId,
          base.actorId,
          base.action,
          base.resourceType,
          base.resourceId,
          JSON.stringify(base.metadata),
          prevHash,
          rowHash,
          base.createdAt,
        ],
      );
      return { ...base, prevHash, rowHash };
    });
  }

  public async listAudit(organizationId: string): Promise<AuditEventRecord[]> {
    const rows = await this.engine.query(
      `SELECT id, organization_id, actor_id, action, resource_type, resource_id,
              metadata, prev_hash, row_hash, created_at
       FROM audit_events WHERE organization_id = $1
       ORDER BY created_at ASC, id ASC`,
      [organizationId],
    );
    return rows.map(mapAudit);
  }

  public async verifyAuditChain(
    organizationId: string,
  ): Promise<{ valid: boolean; checkedCount: number; brokenAtId?: string }> {
    const events = await this.listAudit(organizationId);
    let expectedPrevHash = GENESIS_HASH;
    for (const event of events) {
      if (event.prevHash !== expectedPrevHash) {
        return { valid: false, checkedCount: events.length, brokenAtId: event.id };
      }
      const { prevHash, rowHash, ...base } = event;
      if (computeRowHash(prevHash, base) !== rowHash) {
        return { valid: false, checkedCount: events.length, brokenAtId: event.id };
      }
      expectedPrevHash = rowHash;
    }
    return { valid: true, checkedCount: events.length };
  }
}
