import type { Role } from '@repo/contracts';

export type Action =
  | 'org:read'
  | 'org:update'
  | 'org:delete'
  | 'member:invite'
  | 'member:remove'
  | 'project:create'
  | 'project:read'
  | 'project:update'
  | 'project:delete';

export interface Actor {
  userId: string;
  organizationId: string;
  role: Role | null;
}

export interface Resource {
  organizationId: string;
}

const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Action>> = {
  owner: new Set<Action>([
    'org:read',
    'org:update',
    'org:delete',
    'member:invite',
    'member:remove',
    'project:create',
    'project:read',
    'project:update',
    'project:delete',
  ]),
  admin: new Set<Action>([
    'org:read',
    'org:update',
    'member:invite',
    'member:remove',
    'project:create',
    'project:read',
    'project:update',
    'project:delete',
  ]),
  developer: new Set<Action>(['org:read', 'project:create', 'project:read', 'project:update']),
  viewer: new Set<Action>(['org:read', 'project:read']),
};

export function can(actor: Actor, action: Action, resource: Resource): boolean {
  if (!actor.role) return false;
  if (actor.organizationId !== resource.organizationId) return false;
  return ROLE_PERMISSIONS[actor.role].has(action);
}

export const authz = { can };
