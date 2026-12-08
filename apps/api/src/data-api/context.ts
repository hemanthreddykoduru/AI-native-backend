import type { Context } from 'hono';
import { AppError } from '@repo/contracts';
import {
  verifyJwt,
  type ControlPlane,
  type DbEngine,
  type DbSession,
  type ProjectRecord,
  type ProjectRuntime,
} from '@repo/db';
import type { AuthService } from '../auth/auth-service.js';
import type { OrgServiceContract } from '../orgs/org-service.js';
import type { LocalObjectStorage } from '../storage/local-storage.js';

export interface DataApiDeps {
  controlPlane: ControlPlane;
  runtime: ProjectRuntime;
  authService: AuthService;
  orgService: OrgServiceContract;
  storage: LocalObjectStorage;
}

export type DataApiRole = 'anon' | 'authenticated' | 'service_role';

export interface DataActor {
  role: DataApiRole;
  sub?: string;
  email?: string;
}

export interface ResolvedProject {
  project: ProjectRecord;
  engine: DbEngine;
}

export async function resolveProject(deps: DataApiDeps, ref: string): Promise<ResolvedProject> {
  const project = await deps.controlPlane.getProjectByRef(ref);
  if (!project) {
    throw new AppError('NOT_FOUND', 'Project not found.', 'Check the project ref.');
  }
  const engine = await deps.runtime.engineFor(project);
  return { project, engine };
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function bearerToken(c: Context): string | null {
  const header = c.req.header('authorization');
  if (!header) return null;
  const match = /^bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

function userActorFromToken(token: string, project: ProjectRecord): DataActor | null {
  const payload = verifyJwt(token, project.jwtSecret);
  if (payload?.role !== 'authenticated' || typeof payload.sub !== 'string') return null;
  return {
    role: 'authenticated',
    sub: payload.sub,
    ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
  };
}

export function resolveActor(c: Context, project: ProjectRecord): DataActor {
  const bearer = bearerToken(c);
  const apiKey = c.req.header('apikey') ?? bearer;
  if (!apiKey) {
    throw new AppError(
      'UNAUTHORIZED',
      'Missing API key.',
      'Send the project apikey header from the project keys.',
    );
  }

  let actor: DataActor | null = null;
  if (safeEqual(apiKey, project.anonKey)) {
    actor = { role: 'anon' };
  } else if (safeEqual(apiKey, project.serviceKey)) {
    actor = { role: 'service_role' };
  } else {
    actor = userActorFromToken(apiKey, project);
  }

  if (!actor) {
    throw new AppError('UNAUTHORIZED', 'Invalid API key.', 'Use the anon or service_role key.');
  }

  if (bearer && bearer !== apiKey && actor.role !== 'service_role') {
    if (safeEqual(bearer, project.serviceKey)) return { role: 'service_role' };
    const user = userActorFromToken(bearer, project);
    if (user) return user;
    if (!safeEqual(bearer, project.anonKey)) {
      throw new AppError('UNAUTHORIZED', 'Invalid access token.', 'Sign in to the project again.');
    }
  }

  return actor;
}

export async function runAs<T>(
  engine: DbEngine,
  actor: DataActor,
  fn: (tx: DbSession) => Promise<T>,
): Promise<T> {
  return engine.transaction(async (tx) => {
    await tx.exec(`SET LOCAL ROLE ${actor.role}`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [actor.sub ?? '']);
    await tx.query(`SELECT set_config('request.jwt.claim.role', $1, true)`, [actor.role]);
    await tx.query(`SELECT set_config('request.jwt.claim.email', $1, true)`, [actor.email ?? '']);
    return fn(tx);
  });
}

export function mapDbError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const rawCode =
    typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
  const code = typeof rawCode === 'string' ? rawCode : '';
  switch (code) {
    case '42501':
      return new AppError(
        'FORBIDDEN',
        'Row-level security policy prevented this operation.',
        'Add an RLS policy that permits this role, or use the service_role key.',
      );
    case '23505':
      return new AppError('CONFLICT', 'A row with this key already exists.', 'Use different values.');
    case '23503':
      return new AppError(
        'VALIDATION_ERROR',
        'A referenced row does not exist.',
        'Insert the referenced row first.',
      );
    case '23502':
      return new AppError(
        'VALIDATION_ERROR',
        'A required column is missing.',
        'Include every NOT NULL column.',
      );
    case '22P02':
      return new AppError(
        'VALIDATION_ERROR',
        'A value has the wrong type for its column.',
        'Send values matching the column types.',
      );
    case '42883':
      return new AppError(
        'VALIDATION_ERROR',
        'The function or its arguments do not exist.',
        'Check the function name and argument types.',
      );
    case 'P0001':
      return new AppError(
        'VALIDATION_ERROR',
        'The database rejected this operation.',
        'Check constraints.',
      );
    default:
      return new AppError(
        'INTERNAL_ERROR',
        'The project database rejected the query.',
        'Check the request and retry.',
      );
  }
}
