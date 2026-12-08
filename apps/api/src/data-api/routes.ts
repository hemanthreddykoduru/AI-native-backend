import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { authz } from '@repo/authz';
import {
  AppError,
  ProjectSignInInputSchema,
  ProjectSignUpInputSchema,
  SqlExecInputSchema,
} from '@repo/contracts';
import {
  analyzeSql,
  hashPassword,
  signJwt,
  signProjectUserToken,
  verifyJwt,
  verifyPassword,
  type DbEngine,
  type DbRow,
  type ProjectRecord,
} from '@repo/db';
import { z } from 'zod';
import { SESSION_COOKIE_NAME } from '../auth/routes.js';
import { contentTypeFor } from '../storage/local-storage.js';
import {
  mapDbError,
  resolveActor,
  resolveProject,
  runAs,
  safeEqual,
  type DataActor,
  type DataApiDeps,
} from './context.js';
import {
  buildSelect,
  contentRange,
  parseFilters,
  parseOrder,
  parseRange,
  quoteIdent,
  wantsCount,
  wantsRepresentation,
  type Relations,
} from './rest.js';

const MAX_OBJECT_BYTES = 25 * 1024 * 1024;
const TABLE_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const ACCESS_TOKEN_TTL = 60 * 60;
const REFRESH_TOKEN_DAYS = 30;
const MAILER_AUTOCONFIRM = process.env['BAAS_AUTH_AUTOCONFIRM'] !== 'false';
const USER_COLUMNS =
  'id, email, created_at, email_confirmed_at, last_sign_in_at, banned_until, ' +
  'raw_user_meta_data, raw_app_meta_data';
const SINGULAR_MEDIA_TYPE = 'application/vnd.pgrst.object+json';

interface SessionResponse {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  expires_at: number;
  refresh_token: string;
  user: Record<string, unknown>;
}

function sendJson(c: Context, data: unknown, status: ContentfulStatusCode) {
  return c.json(data as never, status);
}

function sendEmpty(c: Context, status: 201 | 204) {
  return c.body(null, status);
}

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function metadataObject(
  value: unknown,
  fallback: Record<string, unknown> = {},
): Record<string, unknown> {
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
      return fallback;
    }
  }
  return fallback;
}

function supabaseUser(row: DbRow): Record<string, unknown> {
  const createdAt = row['created_at'] ?? null;
  const email = row['email'] ?? null;
  const confirmedAt = row['email_confirmed_at'] ?? null;
  const lastSignInAt = row['last_sign_in_at'] ?? null;
  const id = row['id'];
  return {
    id,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    email_confirmed_at: confirmedAt,
    confirmed_at: confirmedAt,
    last_sign_in_at: lastSignInAt,
    app_metadata: metadataObject(row['raw_app_meta_data'], {
      provider: 'email',
      providers: ['email'],
    }),
    user_metadata: metadataObject(row['raw_user_meta_data']),
    identities:
      email === null
        ? []
        : [
            {
              id,
              user_id: id,
              identity_data: { email },
              provider: 'email',
              created_at: createdAt,
              last_sign_in_at: lastSignInAt,
            },
          ],
    created_at: createdAt,
    updated_at: createdAt,
  };
}

async function issueSession(
  engine: DbEngine,
  project: ProjectRecord,
  user: DbRow,
): Promise<SessionResponse> {
  const id = String(user['id']);
  const email = String(user['email']);
  const accessToken = signProjectUserToken(project, { id, email }, ACCESS_TOKEN_TTL);
  const refreshToken = randomBytes(32).toString('hex');
  await engine.query(
    `INSERT INTO auth.refresh_tokens (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [hashRefreshToken(refreshToken), id, REFRESH_TOKEN_DAYS],
  );
  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: ACCESS_TOKEN_TTL,
    expires_at: Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL,
    refresh_token: refreshToken,
    user: supabaseUser(user),
  };
}

async function createOneTimeToken(
  engine: DbEngine,
  userId: string,
  type: string,
  token = randomBytes(24).toString('hex'),
): Promise<string> {
  await engine.query(
    `INSERT INTO auth.one_time_tokens (token_hash, user_id, token_type, expires_at)
     VALUES ($1, $2, $3, now() + interval '1 hour')`,
    [hashRefreshToken(token), userId, type],
  );
  // No mail transport is configured in this build; surface the token in the server log.
  console.info(`[auth] ${type} token for ${userId}: ${token}`);
  return token;
}

async function consumeOneTimeToken(
  engine: DbEngine,
  type: string,
  token: string,
): Promise<DbRow | null> {
  const hash = hashRefreshToken(token);
  const rows = await engine.query(
    `SELECT u.* FROM auth.one_time_tokens t
     JOIN auth.users u ON u.id = t.user_id
     WHERE t.token_hash = $1 AND t.token_type = $2
       AND t.used = false AND t.expires_at > now()
     LIMIT 1`,
    [hash, type],
  );
  if (!rows[0]) return null;
  await engine.query('UPDATE auth.one_time_tokens SET used = true WHERE token_hash = $1', [hash]);
  return rows[0];
}

async function tableColumns(engine: DbEngine, table: string): Promise<Set<string>> {
  if (!TABLE_RE.test(table)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid table name.', 'Use a plain table name.');
  }
  const rows = await engine.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [table],
  );
  if (rows.length === 0) {
    throw new AppError(
      'NOT_FOUND',
      `Table "${table}" does not exist.`,
      'Create it through the SQL endpoint first.',
    );
  }
  return new Set(rows.map((row) => String(row['column_name'])));
}

function shiftPlaceholders(sql: string, shift: number): string {
  return sql.replace(/\$(\d+)/g, (_, index: string) => `$${String(Number(index) + shift)}`);
}

function requireStorageActor(actor: DataActor): void {
  if (actor.role === 'anon') {
    throw new AppError(
      'UNAUTHORIZED',
      'Sign in to access storage.',
      'Send an authenticated access token or the service_role key.',
    );
  }
}

function keyAfter(c: Context, marker: string): string {
  const path = new URL(c.req.url).pathname;
  const index = path.indexOf(marker);
  if (index < 0) return '';
  return decodeURIComponent(path.slice(index + marker.length));
}

function legacyContentType(key: string): string {
  return contentTypeFor(key);
}

async function requireSqlAccess(
  c: Context,
  deps: DataApiDeps,
  project: { organizationId: string; serviceKey: string },
): Promise<{ actorId: string | null }> {
  const apikey = c.req.header('apikey');
  const authorization = c.req.header('authorization');
  const bearer =
    authorization && /^bearer\s+/i.test(authorization)
      ? authorization.replace(/^bearer\s+/i, '').trim()
      : null;

  if (
    (apikey && safeEqual(apikey, project.serviceKey)) ||
    (bearer && safeEqual(bearer, project.serviceKey))
  ) {
    return { actorId: null };
  }

  const sessionId = getCookie(c, SESSION_COOKIE_NAME);
  if (!sessionId) {
    throw new AppError(
      'UNAUTHORIZED',
      'SQL access requires a platform session or the service_role key.',
      'Sign in to the console or send the service_role key.',
    );
  }
  const session = await deps.authService.getSession(sessionId);
  if (!session) {
    throw new AppError('UNAUTHORIZED', 'Session expired or invalid.', 'Sign in again.');
  }
  const role = await deps.orgService.getMembershipRole(session.user.id, project.organizationId);
  const allowed = authz.can(
    { userId: session.user.id, organizationId: project.organizationId, role },
    'project:update',
    { organizationId: project.organizationId },
  );
  if (!allowed) {
    throw new AppError(
      'FORBIDDEN',
      'You do not have permission to change this project database.',
      'Request the developer or admin role.',
    );
  }
  return { actorId: session.user.id };
}

/** Convert platform errors into the GoTrue error shape used by supabase-js. */
function gotrueError(c: Context, err: unknown) {
  const appErr =
    err instanceof AppError
      ? err
      : new AppError('INTERNAL_ERROR', 'Unexpected auth error.', 'Retry the request.');
  let status: number = appErr.status;
  let errorCode = appErr.code.toLowerCase();

  if (appErr.code === 'UNAUTHORIZED' && appErr.message.toLowerCase().includes('invalid email')) {
    status = 400;
    errorCode = 'invalid_credentials';
  } else if (appErr.code === 'CONFLICT') {
    status = 400;
    errorCode = 'user_already_exists';
  } else if (appErr.code === 'VALIDATION_ERROR') {
    status = 400;
    errorCode = 'validation_failed';
  }
  if (appErr.message.toLowerCase().includes('email not confirmed')) {
    status = 400;
    errorCode = 'email_not_confirmed';
  } else if (appErr.message.toLowerCase().includes('banned')) {
    status = 400;
    errorCode = 'user_banned';
  } else if (appErr.message.toLowerCase().includes('token has expired')) {
    status = 401;
    errorCode = 'otp_expired';
  }

  return c.json(
    { code: status, error_code: errorCode, msg: appErr.message },
    status as ContentfulStatusCode,
  );
}

async function gotrue(c: Context, handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (err) {
    return gotrueError(c, err);
  }
}

async function handleSignUp(
  c: Context,
  deps: DataApiDeps,
): Promise<{
  project: ProjectRecord;
  session: SessionResponse | null;
  user: Record<string, unknown>;
}> {
  const { project, engine } = await resolveProject(deps, c.req.param('ref'));
  resolveActor(c, project);
  const body = ProjectSignUpInputSchema.parse(await c.req.json());
  const email = body.email.trim().toLowerCase();

  let row: DbRow | undefined;
  try {
    const rows = await engine.query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data)
       VALUES ($1, $2, $3, $4)
       RETURNING ${USER_COLUMNS}`,
      [
        email,
        await hashPassword(body.password),
        MAILER_AUTOCONFIRM ? new Date().toISOString() : null,
        JSON.stringify(body.data ?? {}),
      ],
    );
    row = rows[0];
  } catch (err) {
    if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505') {
      throw new AppError(
        'CONFLICT',
        'A user with this email address has already been registered.',
        'Sign in instead, or use another email.',
      );
    }
    throw err;
  }
  if (!row) throw new AppError('INTERNAL_ERROR', 'Could not create user.', 'Retry.');
  const user = supabaseUser(row);

  if (!MAILER_AUTOCONFIRM) {
    await createOneTimeToken(engine, String(row['id']), 'signup');
    return { project, session: null, user };
  }

  const session = await issueSession(engine, project, row);
  return { project, session, user };
}

async function handleSignIn(
  c: Context,
  deps: DataApiDeps,
): Promise<{ project: ProjectRecord; session: SessionResponse }> {
  const { project, engine } = await resolveProject(deps, c.req.param('ref'));
  resolveActor(c, project);
  const body = ProjectSignInInputSchema.parse(await c.req.json());
  const email = body.email.trim().toLowerCase();

  const rows = await engine.query(
    `SELECT ${USER_COLUMNS}, encrypted_password FROM auth.users WHERE email = $1 LIMIT 1`,
    [email],
  );
  const row = rows[0];
  const valid = row ? await verifyPassword(body.password, String(row['encrypted_password'])) : false;
  if (!row || !valid) {
    throw new AppError(
      'UNAUTHORIZED',
      'Invalid email or password.',
      'Check your credentials and try again.',
    );
  }
  const bannedUntil = row['banned_until'];
  const bannedUntilMs =
    bannedUntil instanceof Date
      ? bannedUntil.getTime()
      : typeof bannedUntil === 'string'
        ? new Date(bannedUntil).getTime()
        : 0;
  if (bannedUntilMs > Date.now()) {
    throw new AppError('UNAUTHORIZED', 'User is banned.', 'Contact the project administrator.');
  }
  if (!MAILER_AUTOCONFIRM && !row['email_confirmed_at']) {
    throw new AppError(
      'UNAUTHORIZED',
      'Email not confirmed.',
      'Verify the email address before signing in.',
    );
  }
  await engine.query('UPDATE auth.users SET last_sign_in_at = now() WHERE id = $1', [
    String(row['id']),
  ]);
  row['last_sign_in_at'] = new Date().toISOString();
  const session = await issueSession(engine, project, row);
  return { project, session };
}

async function handleRefresh(c: Context, deps: DataApiDeps): Promise<SessionResponse> {
  const { project, engine } = await resolveProject(deps, c.req.param('ref'));
  resolveActor(c, project);
  const body = z.object({ refresh_token: z.string().min(1) }).parse(await c.req.json());

  const rows = await engine.query(
    `SELECT u.*
     FROM auth.refresh_tokens rt
     JOIN auth.users u ON u.id = rt.user_id
     WHERE rt.token_hash = $1 AND rt.revoked = false AND rt.expires_at > now()
     LIMIT 1`,
    [hashRefreshToken(body.refresh_token)],
  );
  const row = rows[0];
  if (!row) {
    throw new AppError(
      'UNAUTHORIZED',
      'Invalid Refresh Token: Refresh Token Not Found',
      'Sign in again.',
    );
  }
  await engine.query('UPDATE auth.refresh_tokens SET revoked = true WHERE token_hash = $1', [
    hashRefreshToken(body.refresh_token),
  ]);
  return issueSession(engine, project, row);
}

async function resolveProjectUser(
  c: Context,
  deps: DataApiDeps,
): Promise<{ project: ProjectRecord; engine: DbEngine; userId: string }> {
  const { project, engine } = await resolveProject(deps, c.req.param('ref'));
  const actor = resolveActor(c, project);
  if (actor.role !== 'authenticated' || !actor.sub) {
    throw new AppError('UNAUTHORIZED', 'Not authenticated.', 'Sign in to the project.');
  }
  return { project, engine, userId: actor.sub };
}

async function handleGetUser(c: Context, deps: DataApiDeps): Promise<DbRow> {
  const { engine, userId } = await resolveProjectUser(c, deps);
  const rows = await engine.query(
    `SELECT ${USER_COLUMNS} FROM auth.users WHERE id = $1 LIMIT 1`,
    [userId],
  );
  const row = rows[0];
  if (!row) throw new AppError('NOT_FOUND', 'User not found.', 'Sign up again.');
  return row;
}

async function handleUpdateUser(c: Context, deps: DataApiDeps): Promise<DbRow> {
  const { engine, userId } = await resolveProjectUser(c, deps);
  const body = z
    .object({
      email: z.string().email().optional(),
      password: z.string().min(8).max(128).optional(),
      data: z.record(z.string(), z.unknown()).optional(),
      user_metadata: z.record(z.string(), z.unknown()).optional(),
      email_confirm: z.boolean().optional(),
    })
    .parse(await c.req.json());

  if (body.email) {
    await engine.query('UPDATE auth.users SET email = $2 WHERE id = $1', [
      userId,
      body.email.trim().toLowerCase(),
    ]);
  }
  if (body.password) {
    await engine.query('UPDATE auth.users SET encrypted_password = $2 WHERE id = $1', [
      userId,
      await hashPassword(body.password),
    ]);
  }
  const metadata = body.data ?? body.user_metadata;
  if (metadata) {
    await engine.query(
      'UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data || $2::jsonb WHERE id = $1',
      [userId, JSON.stringify(metadata)],
    );
  }
  if (body.email_confirm === true) {
    await engine.query('UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1', [userId]);
  }
  const rows = await engine.query(
    `SELECT ${USER_COLUMNS} FROM auth.users WHERE id = $1 LIMIT 1`,
    [userId],
  );
  const row = rows[0];
  if (!row) throw new AppError('NOT_FOUND', 'User not found.', 'Sign up again.');
  return row;
}

async function handleLogout(c: Context, deps: DataApiDeps): Promise<void> {
  const { project, engine } = await resolveProject(deps, c.req.param('ref'));
  const actor = resolveActor(c, project);
  const body = (await c.req.json().catch(() => ({}))) as { refresh_token?: unknown };
  if (typeof body.refresh_token === 'string' && body.refresh_token.length > 0) {
    await engine.query('UPDATE auth.refresh_tokens SET revoked = true WHERE token_hash = $1', [
      hashRefreshToken(body.refresh_token),
    ]);
  }
  if (actor.role === 'authenticated' && actor.sub) {
    await engine.query('UPDATE auth.refresh_tokens SET revoked = true WHERE user_id = $1', [
      actor.sub,
    ]);
  }
}

// --- REST -----------------------------------------------------------------

function respondRows(
  c: Context,
  rows: DbRow[],
  status: ContentfulStatusCode,
  singular: boolean,
): Response {
  if (!singular) return sendJson(c, rows, status);
  if (rows.length !== 1) {
    throw new AppError(
      'NOT_ACCEPTABLE',
      'JSON object requested, multiple (or no) rows returned',
      'Add a filter that matches exactly one row, or request an array.',
    );
  }
  return c.body(JSON.stringify(rows[0]), status, {
    'content-type': SINGULAR_MEDIA_TYPE,
  });
}

async function loadRelations(engine: DbEngine): Promise<Relations> {
  const columnRows = await engine.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`,
  );
  const columns = new Map<string, Set<string>>();
  for (const row of columnRows) {
    const table = String(row['table_name']);
    const set = columns.get(table) ?? new Set<string>();
    set.add(String(row['column_name']));
    columns.set(table, set);
  }

  const fkRows = await engine.query(
    `SELECT src.relname AS source_table, sa.attname AS source_column,
            tgt.relname AS target_table, ta.attname AS target_column
     FROM pg_constraint c
     JOIN pg_class src ON src.oid = c.conrelid
     JOIN pg_namespace sn ON sn.oid = src.relnamespace AND sn.nspname = 'public'
     JOIN pg_class tgt ON tgt.oid = c.confrelid
     JOIN pg_namespace tn ON tn.oid = tgt.relnamespace AND tn.nspname = 'public'
     JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS s(attnum, ord) ON true
     JOIN LATERAL unnest(c.confkey) WITH ORDINALITY AS t(attnum, ord) ON t.ord = s.ord
     JOIN pg_attribute sa ON sa.attrelid = c.conrelid AND sa.attnum = s.attnum
     JOIN pg_attribute ta ON ta.attrelid = c.confrelid AND ta.attnum = t.attnum
     WHERE c.contype = 'f'`,
  );

  return {
    columns,
    foreignKeys: fkRows.map((row) => ({
      sourceTable: String(row['source_table']),
      sourceColumn: String(row['source_column']),
      targetTable: String(row['target_table']),
      targetColumn: String(row['target_column']),
    })),
  };
}

async function handleRest(c: Context, deps: DataApiDeps): Promise<Response> {
  const { project, engine } = await resolveProject(deps, c.req.param('ref'));
  const actor = resolveActor(c, project);
  const table = c.req.param('table');
  const columns = await tableColumns(engine, table);
  const relations = await loadRelations(engine);
  const qualified = `public.${quoteIdent(table)}`;
  const url = new URL(c.req.url);
  const where = parseFilters(url.searchParams, columns);
  const method = c.req.method.toUpperCase();
  const prefer = c.req.header('prefer') ?? '';
  const singular = (c.req.header('accept') ?? '').includes(SINGULAR_MEDIA_TYPE);

  try {
    if (method === 'GET') {
      const select = buildSelect(url.searchParams.get('select') ?? undefined, table, relations);
      const order = parseOrder(url.searchParams.get('order') ?? undefined, columns);
      const { limit, offset } = parseRange(c);
      const sql = `SELECT ${select} FROM ${qualified} ${where.sql} ${order} LIMIT $${String(
        where.values.length + 1,
      )} OFFSET $${String(where.values.length + 2)}`;
      const countRequested = wantsCount(c);

      const result = await runAs(engine, actor, async (tx) => {
        const rows = await tx.query(sql, [...where.values, limit, offset]);
        if (!countRequested) return { rows, count: null as number | null };
        const countRows = await tx.query(
          `SELECT count(*)::int AS count FROM ${qualified} ${where.sql}`,
          where.values,
        );
        return { rows, count: Number(countRows[0]?.['count'] ?? rows.length) };
      });

      c.header(
        'content-range',
        contentRange(offset, result.rows.length, result.count ?? result.rows.length),
      );
      return respondRows(c, result.rows, 200, singular);
    }

    if (method === 'POST') {
      const body: unknown = await c.req.json().catch(() => null);
      const items = Array.isArray(body) ? body : [body];
      if (
        items.length === 0 ||
        items.length > 500 ||
        items.some((item) => !item || typeof item !== 'object' || Array.isArray(item))
      ) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Body must be an object or an array of objects.',
          'Send JSON rows.',
        );
      }
      const records = items as Record<string, unknown>[];
      const missingDefault = prefer.includes('missing=default');

      const keys: string[] = [];
      if (missingDefault) {
        for (const record of records) {
          for (const key of Object.keys(record)) {
            if (!keys.includes(key)) keys.push(key);
          }
        }
      } else {
        keys.push(...Object.keys(records[0] ?? {}));
        if (records.some((record) => keys.some((key) => !(key in record)))) {
          throw new AppError(
            'VALIDATION_ERROR',
            'All rows must use the same columns.',
            'Send uniform rows, or use Prefer: missing=default.',
          );
        }
      }
      if (keys.length === 0) {
        throw new AppError('VALIDATION_ERROR', 'No columns provided.', 'Send at least one column.');
      }
      for (const key of keys) {
        if (!columns.has(key)) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Unknown column "${key}".`,
            'Check the table columns.',
          );
        }
      }

      const values: unknown[] = [];
      const placeholders = records.map((record) => {
        const inner = keys.map((key) => {
          if (!(key in record)) return 'DEFAULT';
          values.push(record[key]);
          return `$${String(values.length)}`;
        });
        return `(${inner.join(', ')})`;
      });

      const merge = prefer.includes('resolution=merge-duplicates');
      const ignore = prefer.includes('resolution=ignore-duplicates');
      let conflictSql = '';
      if (merge || ignore) {
        const conflictColumns = url.searchParams
          .getAll('on_conflict')
          .flatMap((value) => value.split(','))
          .map((value) => value.trim())
          .filter((value) => value.length > 0);
        if (conflictColumns.length === 0) {
          throw new AppError(
            'VALIDATION_ERROR',
            'on_conflict is required for upserts.',
            'Send ?on_conflict=column.',
          );
        }
        for (const column of conflictColumns) {
          if (!columns.has(column)) {
            throw new AppError(
              'VALIDATION_ERROR',
              `Unknown conflict column "${column}".`,
              'Check the table columns.',
            );
          }
        }
        const target = conflictColumns.map(quoteIdent).join(', ');
        const updates = keys.filter((key) => !conflictColumns.includes(key));
        conflictSql = merge
          ? ` ON CONFLICT (${target}) DO ${
              updates.length
                ? `UPDATE SET ${updates
                    .map((key) => `${quoteIdent(key)} = EXCLUDED.${quoteIdent(key)}`)
                    .join(', ')}`
                : 'NOTHING'
            }`
          : ` ON CONFLICT (${target}) DO NOTHING`;
      }

      const sql = `INSERT INTO ${qualified} (${keys
        .map(quoteIdent)
        .join(', ')}) VALUES ${placeholders.join(', ')}${conflictSql}${
        wantsRepresentation(c) || singular ? ' RETURNING *' : ''
      }`;
      const rows = await runAs(engine, actor, (tx) => tx.query(sql, values));
      if (singular) return respondRows(c, rows, 201, true);
      return wantsRepresentation(c) ? sendJson(c, rows, 201) : sendEmpty(c, 201);
    }

    if (method === 'PATCH') {
      const body: unknown = await c.req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new AppError('VALIDATION_ERROR', 'Body must be an object.', 'Send JSON fields.');
      }
      const patch = body as Record<string, unknown>;
      const keys = Object.keys(patch);
      if (keys.length === 0) {
        throw new AppError('VALIDATION_ERROR', 'No columns provided.', 'Send at least one column.');
      }
      for (const key of keys) {
        if (!columns.has(key)) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Unknown column "${key}".`,
            'Check the table columns.',
          );
        }
      }

      const assignments = keys.map(
        (key, index) => `${quoteIdent(key)} = $${String(index + 1)}`,
      );
      const shiftedWhere = shiftPlaceholders(where.sql, keys.length);
      const values = [...keys.map((key) => patch[key]), ...where.values];
      const sql = `UPDATE ${qualified} SET ${assignments.join(', ')} ${shiftedWhere}${
        wantsRepresentation(c) || singular ? ' RETURNING *' : ''
      }`;
      const rows = await runAs(engine, actor, (tx) => tx.query(sql, values));
      if (singular) return respondRows(c, rows, 200, true);
      return wantsRepresentation(c) ? sendJson(c, rows, 200) : sendEmpty(c, 204);
    }

    if (method === 'DELETE') {
      const sql = `DELETE FROM ${qualified} ${where.sql}${
        wantsRepresentation(c) || singular ? ' RETURNING *' : ''
      }`;
      const rows = await runAs(engine, actor, (tx) => tx.query(sql, where.values));
      if (singular) return respondRows(c, rows, 200, true);
      return wantsRepresentation(c) ? sendJson(c, rows, 200) : sendEmpty(c, 204);
    }

    throw new AppError(
      'VALIDATION_ERROR',
      `Method ${method} is not supported.`,
      'Use GET, POST, PATCH or DELETE.',
    );
  } catch (err) {
    throw mapDbError(err);
  }
}

export function createDataApiRoutes(deps: DataApiDeps): Hono {
  const api = new Hono();

  api.get('/:ref/config', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    return sendJson(
      c,
      {
        ref: project.ref,
        name: project.name,
        apiUrl: `/api/v1/${project.ref}`,
        anonKey: project.anonKey,
        serviceKey: undefined,
      },
      200,
    );
  });

  // --- project end-user auth: legacy paths ------------------------------

  api.post('/:ref/auth/sign-up', async (c) => {
    try {
      const { session, user } = await handleSignUp(c, deps);
      return sendJson(c, session ?? user, 200);
    } catch (err) {
      throw mapDbError(err);
    }
  });

  api.post('/:ref/auth/sign-in', async (c) => {
    try {
      const { session } = await handleSignIn(c, deps);
      return sendJson(c, session, 200);
    } catch (err) {
      throw mapDbError(err);
    }
  });

  api.get('/:ref/auth/user', async (c) => {
    const user = await handleGetUser(c, deps);
    return sendJson(c, { user: supabaseUser(user) }, 200);
  });

  // --- project end-user auth: GoTrue-compatible /auth/v1 -----------------

  api.post('/:ref/auth/v1/signup', (c) =>
    gotrue(c, async () => {
      const { session, user } = await handleSignUp(c, deps);
      return sendJson(c, session ?? user, 200);
    }),
  );

  api.post('/:ref/auth/v1/token', (c) =>
    gotrue(c, async () => {
      const grantType = new URL(c.req.url).searchParams.get('grant_type') ?? 'password';
      if (grantType === 'refresh_token') {
        return sendJson(c, await handleRefresh(c, deps), 200);
      }
      if (grantType === 'password') {
        const { session } = await handleSignIn(c, deps);
        return sendJson(c, session, 200);
      }
      throw new AppError(
        'VALIDATION_ERROR',
        `Unsupported grant_type "${grantType}".`,
        'Use password or refresh_token.',
      );
    }),
  );

  api.get('/:ref/auth/v1/user', (c) =>
    gotrue(c, async () => {
      const user = await handleGetUser(c, deps);
      return sendJson(c, supabaseUser(user), 200);
    }),
  );

  api.put('/:ref/auth/v1/user', (c) =>
    gotrue(c, async () => {
      const user = await handleUpdateUser(c, deps);
      return sendJson(c, supabaseUser(user), 200);
    }),
  );

  const requireServiceActor = async (c: Context) => {
    const { project, engine } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    if (actor.role !== 'service_role') {
      throw new AppError(
        'FORBIDDEN',
        'The admin API requires the service_role key.',
        'Send the project service_role key as the apikey.',
      );
    }
    return { project, engine };
  };

  api.get('/:ref/auth/v1/admin/users', async (c) =>
    gotrue(c, async () => {
      const { engine } = await requireServiceActor(c);
      const rows = await engine.query(
        `SELECT ${USER_COLUMNS} FROM auth.users ORDER BY created_at DESC LIMIT 1000`,
      );
      return sendJson(
        c,
        {
          users: rows.map(supabaseUser),
          aud: 'authenticated',
          nextPage: null,
          lastPage: 1,
          total: rows.length,
        },
        200,
      );
    }),
  );

  api.post('/:ref/auth/v1/admin/users', async (c) =>
    gotrue(c, async () => {
      const { engine } = await requireServiceActor(c);
      const body = z
        .object({
          email: z.string().email(),
          password: z.string().min(8).max(128).optional(),
          email_confirm: z.boolean().optional(),
          user_metadata: z.record(z.string(), z.unknown()).optional(),
          app_metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .parse(await c.req.json());
      const rows = await engine.query(
        `INSERT INTO auth.users
           (email, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_COLUMNS}`,
        [
          body.email.trim().toLowerCase(),
          await hashPassword(body.password ?? randomBytes(24).toString('hex')),
          body.email_confirm ? new Date().toISOString() : null,
          JSON.stringify(body.user_metadata ?? {}),
          JSON.stringify(body.app_metadata ?? { provider: 'email', providers: ['email'] }),
        ],
      );
      const row = rows[0];
      if (!row) throw new AppError('INTERNAL_ERROR', 'Could not create user.', 'Retry.');
      return sendJson(c, supabaseUser(row), 200);
    }),
  );

  api.get('/:ref/auth/v1/admin/users/:userId', async (c) =>
    gotrue(c, async () => {
      const { engine } = await requireServiceActor(c);
      const rows = await engine.query(
        `SELECT ${USER_COLUMNS} FROM auth.users WHERE id = $1 LIMIT 1`,
        [c.req.param('userId')],
      );
      const row = rows[0];
      if (!row) throw new AppError('NOT_FOUND', 'User not found.', 'Check the user ID.');
      return sendJson(c, supabaseUser(row), 200);
    }),
  );

  api.put('/:ref/auth/v1/admin/users/:userId', async (c) =>
    gotrue(c, async () => {
      const { engine } = await requireServiceActor(c);
      const userId = c.req.param('userId');
      const body = z
        .object({
          email: z.string().email().optional(),
          password: z.string().min(8).max(128).optional(),
          email_confirm: z.boolean().optional(),
          user_metadata: z.record(z.string(), z.unknown()).optional(),
          app_metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .parse(await c.req.json());
      if (body.email) {
        await engine.query('UPDATE auth.users SET email = $2 WHERE id = $1', [
          userId,
          body.email.trim().toLowerCase(),
        ]);
      }
      if (body.password) {
        await engine.query('UPDATE auth.users SET encrypted_password = $2 WHERE id = $1', [
          userId,
          await hashPassword(body.password),
        ]);
      }
      if (body.email_confirm === true) {
        await engine.query('UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1', [
          userId,
        ]);
      }
      if (body.user_metadata) {
        await engine.query(
          'UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data || $2::jsonb WHERE id = $1',
          [userId, JSON.stringify(body.user_metadata)],
        );
      }
      if (body.app_metadata) {
        await engine.query(
          'UPDATE auth.users SET raw_app_meta_data = raw_app_meta_data || $2::jsonb WHERE id = $1',
          [userId, JSON.stringify(body.app_metadata)],
        );
      }
      const rows = await engine.query(
        `SELECT ${USER_COLUMNS} FROM auth.users WHERE id = $1 LIMIT 1`,
        [userId],
      );
      const row = rows[0];
      if (!row) throw new AppError('NOT_FOUND', 'User not found.', 'Check the user ID.');
      return sendJson(c, supabaseUser(row), 200);
    }),
  );

  api.delete('/:ref/auth/v1/admin/users/:userId', async (c) =>
    gotrue(c, async () => {
      const { engine } = await requireServiceActor(c);
      const rows = await engine.query('DELETE FROM auth.users WHERE id = $1 RETURNING id', [
        c.req.param('userId'),
      ]);
      if (rows.length === 0) {
        throw new AppError('NOT_FOUND', 'User not found.', 'Check the user ID.');
      }
      return sendJson(c, { id: rows[0]?.['id'] }, 200);
    }),
  );

  api.post('/:ref/auth/v1/logout', (c) =>
    gotrue(c, async () => {
      await handleLogout(c, deps);
      return c.body(null, 204);
    }),
  );

  api.get('/:ref/auth/v1/settings', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    resolveActor(c, project);
    return sendJson(
      c,
      {
        external: { email: true, phone: false, anonymous: false, saml: false },
        disable_signup: false,
        mailer_autoconfirm: MAILER_AUTOCONFIRM,
        phone_autoconfirm: false,
        saml_enabled: false,
      },
      200,
    );
  });

  api.post('/:ref/auth/v1/verify', (c) =>
    gotrue(c, async () => {
      const { project, engine } = await resolveProject(deps, c.req.param('ref'));
      resolveActor(c, project);
      const body = z
        .object({
          type: z.enum(['signup', 'recovery', 'magiclink', 'email']),
          token: z.string().min(1),
        })
        .parse(await c.req.json());
      const row = await consumeOneTimeToken(engine, body.type, body.token);
      if (!row) {
        throw new AppError(
          'UNAUTHORIZED',
          'Token has expired or is invalid',
          'Request a new verification link.',
        );
      }
      if (body.type !== 'recovery') {
        await engine.query('UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1', [
          String(row['id']),
        ]);
        row['email_confirmed_at'] = new Date().toISOString();
      }
      return sendJson(c, await issueSession(engine, project, row), 200);
    }),
  );

  api.post('/:ref/auth/v1/recover', (c) =>
    gotrue(c, async () => {
      const { project, engine } = await resolveProject(deps, c.req.param('ref'));
      resolveActor(c, project);
      const body = z.object({ email: z.string().email() }).parse(await c.req.json());
      const rows = await engine.query('SELECT id FROM auth.users WHERE email = $1 LIMIT 1', [
        body.email.trim().toLowerCase(),
      ]);
      const row = rows[0];
      if (row) await createOneTimeToken(engine, String(row['id']), 'recovery');
      return sendJson(c, {}, 200);
    }),
  );

  api.post('/:ref/auth/v1/otp', (c) =>
    gotrue(c, async () => {
      const { project, engine } = await resolveProject(deps, c.req.param('ref'));
      resolveActor(c, project);
      const body = z
        .object({
          email: z.string().email(),
          create_user: z.boolean().optional(),
          data: z.record(z.string(), z.unknown()).optional(),
        })
        .parse(await c.req.json());
      const email = body.email.trim().toLowerCase();
      const rows = await engine.query('SELECT id FROM auth.users WHERE email = $1 LIMIT 1', [email]);
      let userId = rows[0] ? String(rows[0]['id']) : null;
      if (!userId && body.create_user !== false) {
        const created = await engine.query(
          `INSERT INTO auth.users (email, encrypted_password, raw_user_meta_data)
           VALUES ($1, $2, $3) RETURNING id`,
          [email, await hashPassword(randomBytes(24).toString('hex')), JSON.stringify(body.data ?? {})],
        );
        userId = created[0] ? String(created[0]['id']) : null;
      }
      if (userId) await createOneTimeToken(engine, userId, 'magiclink');
      return sendJson(c, {}, 200);
    }),
  );

  api.post('/:ref/auth/v1/resend', (c) =>
    gotrue(c, async () => {
      const { project, engine } = await resolveProject(deps, c.req.param('ref'));
      resolveActor(c, project);
      const body = z
        .object({ type: z.string().default('signup'), email: z.string().email() })
        .parse(await c.req.json());
      const rows = await engine.query('SELECT id FROM auth.users WHERE email = $1 LIMIT 1', [
        body.email.trim().toLowerCase(),
      ]);
      const row = rows[0];
      if (row) {
        await createOneTimeToken(
          engine,
          String(row['id']),
          body.type === 'signup' ? 'signup' : 'recovery',
        );
      }
      return sendJson(c, { message_id: randomUUID() }, 200);
    }),
  );

  // --- SQL editor (service_role key or console member) ------------------

  api.post('/:ref/db/sql', async (c) => {
    const { project, engine } = await resolveProject(deps, c.req.param('ref'));
    const access = await requireSqlAccess(c, deps, project);
    const body = SqlExecInputSchema.parse(await c.req.json());
    const analysis = analyzeSql(body.sql);
    if (!analysis.valid) {
      throw new AppError(
        'VALIDATION_ERROR',
        `SQL parse error: ${analysis.error ?? 'unknown'}`,
        'Fix the SQL and retry.',
      );
    }

    try {
      await engine.exec(body.sql);
    } catch (err) {
      throw mapDbError(err);
    }

    await deps.controlPlane.appendAudit({
      organizationId: project.organizationId,
      actorId: access.actorId,
      action: 'db.sql_executed',
      resourceType: 'project_database',
      resourceId: project.id,
      metadata: { risk: analysis.overallRisk, statements: analysis.statements.length },
    });

    return sendJson(
      c,
      {
        ok: true,
        risk: analysis.overallRisk,
        statements: analysis.statements.map((statement) => ({
          type: statement.type,
          risk: statement.risk,
        })),
      },
      200,
    );
  });

  // --- PostgREST-style data API -----------------------------------------

  api.all('/:ref/rest/v1/:table', (c) => handleRest(c, deps));
  api.all('/:ref/rest/:table', (c) => handleRest(c, deps));

  api.post('/:ref/rest/v1/rpc/:fn', async (c) => {
    const { project, engine } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    const fn = c.req.param('fn');
    if (!TABLE_RE.test(fn)) {
      throw new AppError('VALIDATION_ERROR', 'Invalid function name.', 'Use a plain function name.');
    }
    const meta = await engine.query(
      `SELECT p.proname, p.proretset,
              COALESCE(p.proargnames, ARRAY[]::text[]) AS argnames,
              COALESCE(p.proargtypes::oid[], ARRAY[]::oid[]) AS argtypes
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = $1`,
      [fn],
    );
    if (meta.length === 0) {
      throw new AppError('NOT_FOUND', `Function "${fn}" does not exist.`, 'Create it first.');
    }

    const body: unknown = await c.req.json().catch(() => ({}));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError('VALIDATION_ERROR', 'RPC body must be an object.', 'Send named arguments.');
    }
    const args = body as Record<string, unknown>;

    const overloads = meta.map((row) => {
      const names = Array.isArray(row['argnames']) ? row['argnames'].map(String) : [];
      const types = Array.isArray(row['argtypes']) ? row['argtypes'] : [];
      return { names, types, setReturning: row['proretset'] === true };
    });
    const overload = overloads.find(
      (entry) =>
        Object.keys(args).every((key) => entry.names.includes(key)) &&
        entry.names.filter((name) => name.length > 0).length >= Object.keys(args).length,
    );
    if (!overload) {
      throw new AppError(
        'VALIDATION_ERROR',
        `No overload of "${fn}" accepts those arguments.`,
        'Check the function signature.',
      );
    }

    const values: unknown[] = [];
    const paramSql = Object.keys(args).map((key) => {
      if (!overload.names.includes(key)) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Unknown argument "${key}".`,
          `Expected: ${overload.names.join(', ') || 'none'}.`,
        );
      }
      values.push(args[key]);
      return `${quoteIdent(key)} => $${String(values.length)}`;
    });

    const sql = `SELECT * FROM public.${quoteIdent(fn)}(${paramSql.join(', ')})`;
    const rows = await runAs(engine, actor, (tx) => tx.query(sql, values));
    if (overload.setReturning) {
      const keys = Object.keys(rows[0] ?? {});
      if (keys.length === 1) {
        const key = keys[0] ?? '';
        return sendJson(
          c,
          rows.map((row) => row[key]),
          200,
        );
      }
      return sendJson(c, rows, 200);
    }
    if (rows.length === 1) {
      const row = rows[0] ?? {};
      const keys = Object.keys(row);
      if (keys.length === 1) return sendJson(c, row[keys[0] ?? ''] ?? null, 200);
      return sendJson(c, row, 200);
    }
    return sendJson(c, rows, 200);
  });

  // --- storage ----------------------------------------------------------

  api.get('/:ref/storage/v1/bucket', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    return sendJson(c, await deps.storage.listBuckets(project.ref), 200);
  });

  api.post('/:ref/storage/v1/bucket', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const body = z
      .object({
        name: z
          .string()
          .min(1)
          .max(63)
          .regex(/^[a-z0-9][a-z0-9._-]*$/),
        public: z.boolean().optional(),
      })
      .parse(await c.req.json());
    const bucket = await deps.storage.createBucket(
      project.ref,
      body.name,
      body.public ?? false,
    );
    return sendJson(c, bucket, 200);
  });

  api.put('/:ref/storage/v1/bucket/:bucketId', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const body = z.object({ public: z.boolean() }).parse(await c.req.json());
    const bucket = await deps.storage.setBucketPublic(
      project.ref,
      c.req.param('bucketId'),
      body.public,
    );
    return sendJson(c, bucket, 200);
  });

  api.get('/:ref/storage/v1/object/public/:bucket/*', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/v1/object/public/${bucket}/`);
    if (!(await deps.storage.isPublic(project.ref, bucket))) {
      throw new AppError(
        'FORBIDDEN',
        'Bucket is not public.',
        'Mark the bucket public or use an authenticated request.',
      );
    }
    const data = await deps.storage.get(project.ref, bucket, key);
    if (!data) throw new AppError('NOT_FOUND', 'Object not found.', 'Check the object key.');
    const body = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    return c.body(body, 200, {
      'content-type': legacyContentType(key),
      'content-length': String(data.byteLength),
      'cache-control': 'public, max-age=3600',
    });
  });

  api.post('/:ref/storage/v1/object/list/:bucket', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucket = c.req.param('bucket');
    const body = z
      .object({
        prefix: z.string().optional(),
        limit: z.number().int().min(1).max(1000).optional(),
        offset: z.number().int().min(0).optional(),
      })
      .parse(await c.req.json().catch(() => ({})));
    const objects = await deps.storage.list(
      project.ref,
      bucket,
      body.prefix ?? '',
      body.limit ?? 100,
      body.offset ?? 0,
    );
    return sendJson(c, objects, 200);
  });

  api.post('/:ref/storage/v1/object/sign/:bucket/*', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/v1/object/sign/${bucket}/`);
    if (!key) {
      throw new AppError('VALIDATION_ERROR', 'Missing object key.', 'Sign a concrete object path.');
    }
    const body = z
      .object({ expiresIn: z.number().int().min(1).max(604_800) })
      .parse(await c.req.json());
    const token = signJwt(
      { purpose: 'storage', ref: project.ref, bucket, key },
      project.jwtSecret,
      body.expiresIn,
    );
    return sendJson(
      c,
      {
        signedURL: `/api/v1/${project.ref}/storage/v1/object/sign/${bucket}/${key}?token=${token}`,
      },
      200,
    );
  });

  api.get('/:ref/storage/v1/object/sign/:bucket/*', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/v1/object/sign/${bucket}/`);
    const token = new URL(c.req.url).searchParams.get('token') ?? '';
    const payload = verifyJwt(token, project.jwtSecret);
    if (
      !payload ||
      payload['purpose'] !== 'storage' ||
      payload['ref'] !== project.ref ||
      payload['bucket'] !== bucket ||
      payload['key'] !== key
    ) {
      throw new AppError('UNAUTHORIZED', 'Invalid or expired signed URL.', 'Request a new URL.');
    }
    const data = await deps.storage.get(project.ref, bucket, key);
    if (!data) throw new AppError('NOT_FOUND', 'Object not found.', 'Check the object key.');
    const body = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    return c.body(body, 200, {
      'content-type': legacyContentType(key),
      'content-length': String(data.byteLength),
      'cache-control': 'private, max-age=0',
    });
  });

  const uploadObject = async (c: Context) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/v1/object/${bucket}/`);
    if (!key) {
      throw new AppError('VALIDATION_ERROR', 'Missing object key.', 'Upload to /object/<bucket>/<key>.');
    }

    let buffer: ArrayBuffer;
    const contentType = c.req.header('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const form = await c.req.parseBody();
      const file = Object.values(form).find(
        (value) =>
          typeof value === 'object' &&
          typeof (value as { arrayBuffer?: unknown }).arrayBuffer === 'function',
      ) as { arrayBuffer(): Promise<ArrayBuffer> } | undefined;
      if (!file) {
        throw new AppError('VALIDATION_ERROR', 'Missing file.', 'Send a file field.');
      }
      buffer = await file.arrayBuffer();
    } else {
      buffer = await c.req.arrayBuffer();
    }

    if (buffer.byteLength === 0) {
      throw new AppError('VALIDATION_ERROR', 'Empty object.', 'Send a non-empty body.');
    }
    if (buffer.byteLength > MAX_OBJECT_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'Object too large.', 'Upload at most 25 MiB.');
    }
    const stored = await deps.storage.put(project.ref, bucket, key, new Uint8Array(buffer));
    return sendJson(c, { Key: `${bucket}/${stored.key}`, size: stored.size }, 200);
  };

  api.put('/:ref/storage/v1/object/:bucket/*', uploadObject);
  api.post('/:ref/storage/v1/object/:bucket/*', uploadObject);

  api.delete('/:ref/storage/v1/object/:bucket', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucket = c.req.param('bucket');
    const body = z
      .object({ prefixes: z.array(z.string().min(1)).min(1) })
      .parse(await c.req.json());
    const removed: string[] = [];
    for (const prefix of body.prefixes) {
      if (await deps.storage.delete(project.ref, bucket, prefix)) {
        removed.push(prefix);
      }
    }
    return sendJson(c, removed, 200);
  });

  api.get('/:ref/storage/v1/bucket/:bucketId', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucketId = c.req.param('bucketId');
    const buckets = await deps.storage.listBuckets(project.ref);
    const bucket = buckets.find((entry) => entry.id === bucketId);
    if (!bucket) {
      throw new AppError('NOT_FOUND', 'Bucket not found.', 'Check the bucket name.');
    }
    return sendJson(c, bucket, 200);
  });

  api.delete('/:ref/storage/v1/bucket/:bucketId', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    await deps.storage.removeBucket(project.ref, c.req.param('bucketId'));
    return sendJson(c, { message: 'Bucket deleted' }, 200);
  });

  api.get('/:ref/storage/v1/object/:bucket/*', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/v1/object/${bucket}/`);
    const data = await deps.storage.get(project.ref, bucket, key);
    if (!data) {
      throw new AppError('NOT_FOUND', 'Object not found.', 'Check the bucket and key.');
    }
    const body = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    return c.body(body, 200, {
      'content-type': legacyContentType(key),
      'content-length': String(data.byteLength),
      'cache-control': 'private, max-age=0',
    });
  });

  api.delete('/:ref/storage/v1/object/:bucket/*', async (c) => {
    const { project } = await resolveProject(deps, c.req.param('ref'));
    const actor = resolveActor(c, project);
    requireStorageActor(actor);
    const bucket = c.req.param('bucket');
    const key = keyAfter(c, `/storage/v1/object/${bucket}/`);
    const deleted = await deps.storage.delete(project.ref, bucket, key);
    if (!deleted) {
      throw new AppError('NOT_FOUND', 'Object not found.', 'Check the bucket and key.');
    }
    return sendJson(c, { deleted: true }, 200);
  });

  return api;
}
