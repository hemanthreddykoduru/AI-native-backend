import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AppError, type Role } from '@repo/contracts';

export interface Organization {
  id: string;
  name: string;
  slug: string;
}

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  ref?: string;
}

export interface ProjectKeys {
  ref: string;
  apiUrl: string;
  anonKey: string;
  serviceKey: string;
}

export interface OrgMember {
  userId: string;
  email: string;
  name: string;
  role: Role;
}

export interface ProjectSchema {
  policies: Array<{
    schema: string;
    table: string;
    name: string;
    command: string;
    roles: string[];
  }>;
  extensions: Array<{ name: string; schema: string; version: string }>;
  tables: Array<{
    schema: string;
    name: string;
    rlsEnabled: boolean;
    columns: Array<{
      name: string;
      dataType: string;
      isNullable: boolean;
      defaultValue: string | null;
      isPrimaryKey: boolean;
    }>;
  }>;
  inspectedAt: string;
}

export interface OrgServiceContract {
  getMembershipRole(userId: string, organizationId: string): Role | null | Promise<Role | null>;
  createOrganization(
    userId: string,
    input: { name: string; slug: string },
  ): Organization | Promise<Organization>;
  listOrganizationsForUser(userId: string): Organization[] | Promise<Organization[]>;
  getOrganization(organizationId: string): Organization | Promise<Organization>;
  createProject(
    organizationId: string,
    input: { name: string; slug: string },
  ): Project | Promise<Project>;
  listProjects(organizationId: string): Project[] | Promise<Project[]>;
  inviteMember(
    organizationId: string,
    input: { email: string; role: Exclude<Role, 'owner'> },
  ): { invitationId: string; token: string } | Promise<{ invitationId: string; token: string }>;
  acceptInvitation(
    userId: string,
    userEmail: string,
    token: string,
  ): Membership | Promise<Membership>;
  removeMember(organizationId: string, targetUserId: string): void | Promise<void>;
  getProjectKeys?(
    organizationId: string,
    projectId: string,
  ): ProjectKeys | null | Promise<ProjectKeys | null>;
  getProjectSchema?(
    organizationId: string,
    projectId: string,
  ): ProjectSchema | null | Promise<ProjectSchema | null>;
  listMembers?(organizationId: string): OrgMember[] | Promise<OrgMember[]>;
}

export interface Membership {
  organizationId: string;
  userId: string;
  role: Role;
}

interface StoredInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: Exclude<Role, 'owner'>;
  tokenHash: string;
  expiresAt: number;
  used: boolean;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class OrgService implements OrgServiceContract {
  private readonly orgs = new Map<string, Organization>();
  private readonly orgSlugs = new Set<string>();
  private readonly memberships = new Map<string, Membership>();
  private readonly projects = new Map<string, Project>();
  private readonly invitations = new Map<string, StoredInvitation>();
  private readonly now: () => number;
  private readonly inviteTtlMs: number;

  constructor(options: { now?: () => number; inviteTtlMs?: number } = {}) {
    this.now = options.now ?? (() => Date.now());
    this.inviteTtlMs = options.inviteTtlMs ?? 7 * 24 * 60 * 60 * 1000;
  }

  private membershipKey(orgId: string, userId: string): string {
    return `${orgId}:${userId}`;
  }

  public getMembershipRole(userId: string, organizationId: string): Role | null {
    return this.memberships.get(this.membershipKey(organizationId, userId))?.role ?? null;
  }

  public createOrganization(
    userId: string,
    input: { name: string; slug: string },
  ): Organization {
    if (this.orgSlugs.has(input.slug)) {
      throw new AppError('CONFLICT', 'Organization slug already exists.', 'Choose another slug.');
    }
    const org: Organization = {
      id: randomUUID(),
      name: input.name,
      slug: input.slug,
    };
    this.orgs.set(org.id, org);
    this.orgSlugs.add(org.slug);
    this.memberships.set(this.membershipKey(org.id, userId), {
      organizationId: org.id,
      userId,
      role: 'owner',
    });
    return org;
  }

  public listOrganizationsForUser(userId: string): Organization[] {
    const result: Organization[] = [];
    for (const m of this.memberships.values()) {
      if (m.userId === userId) {
        const org = this.orgs.get(m.organizationId);
        if (org) result.push(org);
      }
    }
    return result;
  }

  public getOrganization(organizationId: string): Organization {
    const org = this.orgs.get(organizationId);
    if (!org) {
      throw new AppError('NOT_FOUND', 'Organization not found.', 'Check the organization ID.');
    }
    return org;
  }

  public createProject(
    organizationId: string,
    input: { name: string; slug: string },
  ): Project {
    this.getOrganization(organizationId);
    for (const p of this.projects.values()) {
      if (p.organizationId === organizationId && p.slug === input.slug) {
        throw new AppError('CONFLICT', 'Project slug already exists.', 'Choose another slug.');
      }
    }
    const project: Project = {
      id: randomUUID(),
      organizationId,
      name: input.name,
      slug: input.slug,
    };
    this.projects.set(project.id, project);
    return project;
  }

  public listProjects(organizationId: string): Project[] {
    this.getOrganization(organizationId);
    return [...this.projects.values()].filter((p) => p.organizationId === organizationId);
  }

  public inviteMember(
    organizationId: string,
    input: { email: string; role: Exclude<Role, 'owner'> },
  ): { invitationId: string; token: string } {
    this.getOrganization(organizationId);
    const token = randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    const id = randomUUID();
    this.invitations.set(tokenHash, {
      id,
      organizationId,
      email: input.email.trim().toLowerCase(),
      role: input.role,
      tokenHash,
      expiresAt: this.now() + this.inviteTtlMs,
      used: false,
    });
    return { invitationId: id, token };
  }

  public acceptInvitation(userId: string, userEmail: string, token: string): Membership {
    const tokenHash = hashToken(token);
    const inv = this.invitations.get(tokenHash);
    if (!inv || inv.used || inv.expiresAt <= this.now()) {
      throw new AppError(
        'UNAUTHORIZED',
        'Invalid or expired invitation token.',
        'Request a new invitation.',
      );
    }
    if (inv.email !== userEmail.trim().toLowerCase()) {
      throw new AppError(
        'FORBIDDEN',
        'Invitation is for a different email address.',
        'Sign in with the invited email address.',
      );
    }
    inv.used = true;
    const membership: Membership = {
      organizationId: inv.organizationId,
      userId,
      role: inv.role,
    };
    this.memberships.set(this.membershipKey(inv.organizationId, userId), membership);
    return membership;
  }

  public removeMember(organizationId: string, targetUserId: string): void {
    const key = this.membershipKey(organizationId, targetUserId);
    const existing = this.memberships.get(key);
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Membership not found.', 'Check the user ID.');
    }
    if (existing.role === 'owner') {
      throw new AppError(
        'FORBIDDEN',
        'Cannot remove the organization owner.',
        'Transfer ownership before removing this member.',
      );
    }
    this.memberships.delete(key);
  }
}
