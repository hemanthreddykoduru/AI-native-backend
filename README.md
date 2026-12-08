# Vibe Push

An AI-native, Supabase-style backend platform: Postgres projects with real Row-Level Security,
JWT-based project auth, a PostgREST-style data API, private object storage, and audited,
preview-first schema changes.

The platform runs out of the box on an embedded PostgreSQL (PGlite) instance, so there is nothing
to install or provision. Set `DATABASE_URL` to use a real PostgreSQL 18 server instead.

## What works today

| Supabase primitive | Status |
|---|---|
| Postgres project databases | ✅ One database per project (a real DB on `DATABASE_URL`, an isolated embedded instance otherwise) |
| Auth (project end users) | ✅ GoTrue-compatible `/auth/v1/signup`, `/auth/v1/token` (password + refresh_token), `/auth/v1/verify`, `/auth/v1/recover`, `/auth/v1/otp`, `/auth/v1/resend`, `/auth/v1/settings`, `/auth/v1/user`, `/auth/v1/logout`, service-role `/auth/v1/admin/users`; user metadata, email confirmation, magic links, HS256 access tokens, rotating refresh tokens, scrypt hashing |
| RLS + `auth.uid()` / `auth.role()` / `auth.email()` | ✅ Roles `anon`, `authenticated`, `service_role`; policies enforced by Postgres itself |
| API keys | ✅ Per-project `anon` and `service_role` keys, signed with the project JWT secret |
| PostgREST-style data API | ✅ `/rest/v1/:table`, filters (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `is`, `in`), `select` with FK embeddings (`comments(*)`, `todos(title)`), `order`, `limit`/`offset`/`Range`, `Prefer: return=representation`, `count=exact`, upserts (`on_conflict`, `resolution=merge-duplicates`), singular responses (`application/vnd.pgrst.object+json`), `missing=default`, and `/rest/v1/rpc/:fn` |
| Storage | ✅ Buckets per project (private or public): PUT/POST/GET/DELETE objects (25 MiB), listing, bucket CRUD, signed URLs, public object URLs |
| SQL editor | ✅ `POST /:ref/db/sql` guarded by the SQL analyzer, audited |
| Audit trail | ✅ Append-only, SHA-256 hash-chained, redacted metadata |
| Organizations / projects / RBAC / invitations | ✅ Persisted in Postgres |
| AI schema proposals | ✅ Propose → analyze → preview-pass → hash-bound approval → apply, recorded in the audit trail |
| Realtime, Edge Functions, refresh tokens, client SDKs/CLI | ❌ Not implemented yet |

## Architecture

```
apps/web         React 19 + Vite console (orgs, projects, schema browser, SQL assistant, keys)
apps/api         Hono server
  ├─ /api/auth/*      platform sign-up / sign-in / sessions
  ├─ /api/orgs/*      orgs, projects, members, audit, schema, keys, AI proposals
  └─ /api/v1/:ref/*   per-project Supabase-compatible surface
       ├─ auth/*      project end-user auth (JWT)
       ├─ rest/:table PostgREST-style data API
       ├─ db/sql      audited SQL editor
       ├─ storage/*   private object storage
       └─ config      public project config (ref + anon key)
packages/db      Postgres engine (PGlite or postgres-js), migrations, control plane,
                 per-project database runtime, JWT, password hashing, SQL analyzer,
                 migration pipeline, Guardian, RLS simulator
packages/audit   Hash-chained audit log primitives
packages/authz   Role → permission matrix
packages/contracts  Zod schemas + stable error envelope
packages/ui      Design-system components and tokens
```

### Relationship to supabase/supabase

Supabase's monorepo mainly ships Studio, docs and the self-hosting compose file; the data plane is
separate services behind an Envoy gateway: PostgREST (`/rest/v1`), GoTrue (`/auth/v1`), Storage
(`/storage/v1`), Realtime, Edge Functions and postgres-meta. We implement the same HTTP contracts in
a single Hono process, with Postgres doing RLS authorization. There is no gateway or extra service to
run. The compatibility surface is `/api/v1/<ref>`; point a Supabase client at that base URL:

```ts
import { createClient } from '@supabase/supabase-js'

const supabase = createClient('http://localhost:3001/api/v1/<ref>', '<anon-key>')

await supabase.auth.signUp({ email: 'user@example.com', password: 'password-123' })
await supabase.auth.signInWithPassword({ email: 'user@example.com', password: 'password-123' })
const { data } = await supabase.from('notes').select('*').eq('done', false).order('id')
await supabase.storage.from('avatars').upload('me.png', file)
await supabase.storage.from('avatars').createSignedUrl('me.png', 60)
```

Supported: auth v1 (email/password + refresh + service-role admin users), REST v1 (select with FK
embeddings, filters, order, range, upsert, single, RPC), and storage v1 (upload/download/list/sign,
bucket CRUD, public buckets). Not yet: Realtime, Edge Functions, GraphQL, OAuth and MFA.

Each request to `/api/v1/:ref/rest/*` runs inside a transaction that does
`SET LOCAL ROLE anon|authenticated|service_role` and sets the
`request.jwt.claim.*` settings. Postgres then applies the project's RLS policies — the API does not
filter rows in application code.

## Quickstart

```bash
pnpm install
cp .env.example .env

# API on :3001 (embedded Postgres, no Docker needed)
pnpm --filter @repo/api dev

# Console on :3000 (proxies /api to :3001)
pnpm --filter @repo/web dev
```

Open http://localhost:3000, create an account, then create an organization and a project.

To use a real Postgres server instead:

```bash
docker compose -f infra/docker-compose.yml up -d
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/baas_control
pnpm --filter @repo/api dev
```

Migrations are applied automatically at API startup. `pnpm --filter @repo/db db:migrate` and
`db:seed` are available as well.

## Data API

All project requests need the `apikey` header. Sign in as a project user and send the access token
as a bearer token.

```bash
# Project config (public)
curl http://localhost:3001/api/v1/$REF/config

# Project end-user auth
curl -X POST http://localhost:3001/api/v1/$REF/auth/sign-up \
  -H "apikey: $ANON_KEY" -H "content-type: application/json" \
  -d '{"email":"user@example.com","password":"password-123"}'

# Create a table + an RLS policy (service_role key or a signed-in console member)
curl -X POST http://localhost:3001/api/v1/$REF/db/sql \
  -H "apikey: $SERVICE_KEY" -H "content-type: application/json" \
  -d '{"sql":"create table notes (id bigint generated by default as identity primary key, user_id uuid not null, body text not null); alter table notes enable row level security; create policy notes_owner on notes for all using (user_id = auth.uid()) with check (user_id = auth.uid());"}'

# Insert as an authenticated project user
curl -X POST "http://localhost:3001/api/v1/$REF/rest/notes" \
  -H "apikey: $ANON_KEY" -H "authorization: Bearer $ACCESS_TOKEN" \
  -H "content-type: application/json" -H "prefer: return=representation" \
  -d '{"user_id":"'$USER_ID'","body":"hello"}'

# Query with filters, ordering and pagination
curl "http://localhost:3001/api/v1/$REF/rest/notes?body=like.*hello*&order=id.desc&limit=20" \
  -H "apikey: $ANON_KEY" -H "authorization: Bearer $ACCESS_TOKEN"
```

Project keys are issued when a project is created and can be read at
`GET /api/orgs/:orgId/projects/:projectId/keys` (the service key is only returned to owners and
admins). The same API is exposed under the GoTrue/PostgREST paths used by `supabase-js`:
`/auth/v1/*`, `/rest/v1/*`, and `/storage/v1/*`, relative to the project base URL.

### Storage

```bash
curl -X PUT "http://localhost:3001/api/v1/$REF/storage/v1/object/avatars/me.txt" \
  -H "apikey: $ANON_KEY" -H "authorization: Bearer $ACCESS_TOKEN" --data-binary "hello"
curl "http://localhost:3001/api/v1/$REF/storage/v1/object/avatars/me.txt" \
  -H "apikey: $ANON_KEY" -H "authorization: Bearer $ACCESS_TOKEN"
```

## Security model

- Platform sessions: HttpOnly, SameSite=Lax cookie; scrypt password hashes; per-IP/email lockout.
- Project keys and user tokens are HS256 JWTs scoped to a project ref; user tokens expire after one
  hour.
- RLS is enforced by Postgres: `anon` is unauthenticated, `authenticated` carries `auth.uid()`, and
  `service_role` bypasses RLS (never ship it to a browser).
- The audit log is append-only with a SHA-256 hash chain and redacted sensitive metadata; the
  control-plane database also revokes UPDATE/DELETE on `audit_events` from the `app_user` role.
- The SQL editor rejects unparseable SQL and classifies destructive statements; every execution is
  audited. Service-role data API access is CORS-enabled for SDK use.

## Quality gates

```bash
pnpm lint
pnpm typecheck
pnpm test          # includes a real Postgres RLS integration test (Docker) + PGlite end-to-end
pnpm build
```

## Known limitations

- Realtime, Edge Functions and OAuth providers are not implemented. Email confirmation and
  magic-link tokens are generated and logged by the API because no mail transport is configured.
- Objects are stored on the local filesystem (`BAAS_DATA_DIR/storage`); S3 is only wired into the
  legacy console pages.
- All console tabs use the real API. Email confirmation, recovery and magic-link tokens are
  written to the API log because no project mail transport is configured; OAuth, phone auth, MFA
  and SAML are not implemented.
- Project databases are created lazily on first data-plane request. On a shared Postgres server the
  API needs permission to `CREATE DATABASE`.
