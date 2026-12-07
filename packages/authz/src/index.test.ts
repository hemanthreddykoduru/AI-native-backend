import { describe, expect, it } from 'vitest';
import { authz, type Action } from './index.js';

const ALL_ACTIONS: Action[] = [
  'org:read',
  'org:update',
  'org:delete',
  'member:invite',
  'member:remove',
  'project:create',
  'project:read',
  'project:update',
  'project:delete',
];

describe('authz.can role matrix', () => {
  it('allows owner all actions in own org', () => {
    for (const action of ALL_ACTIONS) {
      expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'owner' }, action, { organizationId: 'org1' })).toBe(true);
    }
  });

  it('allows admin all actions except org:delete', () => {
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'admin' }, 'org:delete', { organizationId: 'org1' })).toBe(false);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'admin' }, 'member:invite', { organizationId: 'org1' })).toBe(true);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'admin' }, 'project:delete', { organizationId: 'org1' })).toBe(true);
  });

  it('allows developer read/create/update on projects, denies member/org admin', () => {
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'developer' }, 'project:create', { organizationId: 'org1' })).toBe(true);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'developer' }, 'project:delete', { organizationId: 'org1' })).toBe(false);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'developer' }, 'member:invite', { organizationId: 'org1' })).toBe(false);
  });

  it('allows viewer read-only actions', () => {
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'viewer' }, 'org:read', { organizationId: 'org1' })).toBe(true);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'viewer' }, 'project:read', { organizationId: 'org1' })).toBe(true);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'viewer' }, 'project:create', { organizationId: 'org1' })).toBe(false);
  });

  it('denies cross-org access and null role', () => {
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: 'owner' }, 'org:read', { organizationId: 'org2' })).toBe(false);
    expect(authz.can({ userId: 'u1', organizationId: 'org1', role: null }, 'org:read', { organizationId: 'org1' })).toBe(false);
  });
});
