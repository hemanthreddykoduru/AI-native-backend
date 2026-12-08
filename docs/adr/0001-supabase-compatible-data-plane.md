# ADR 0001: Supabase-compatible data plane in a single API process

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The platform is modelled on Supabase. Supabase's own monorepo
(`github.com/supabase/supabase`) is mostly Studio, docs and the self-hosting Docker Compose file;
the data plane is composed of independent services behind an Envoy gateway:

| Service | Path prefix | Responsibility |
|---|---|---|
| PostgREST | `/rest/v1` | Table CRUD, filters, embedding, RPC, OpenAPI |
| GoTrue | `/auth/v1` | Sign-up, token grants, refresh, user management |
| Storage API | `/storage/v1` | Buckets, objects, signed URLs, image transforms |
| Realtime | `/realtime/v1` | WAL-backed websocket subscriptions |
| Edge Runtime | `/functions/v1` | Deno functions |

`docker/docker-compose.yml` additionally runs Postgres, postgres-meta, Supavisor (pooler) and
imgproxy. Operating that many services is disproportionate for this project, which already has a
Hono server and a small control plane.

## Decision

Implement the same HTTP contracts in the existing Hono API, one process:

- Project-scoped base URL: `/api/v1/<ref>`.
- `supabase-js`-compatible aliases: `/auth/v1/*`, `/rest/v1/*`, `/storage/v1/*`.
- Legacy aliases (`/auth/sign-up`, `/rest/:table`) remain for the current console.
- Postgres enforces RLS per request via `SET LOCAL ROLE` plus `request.jwt.claim.*` settings.
- Refresh tokens are stored hashed in the project database and rotated on use.
- Storage uses a local filesystem driver in the same layout as the Storage API's `file` backend.
- Persistence has two engines: embedded PGlite for zero-config local use, postgres-js when
  `DATABASE_URL` is set.

## Consequences

Positive:

- One install, one port, one set of logs; no gateway or per-service containers.
- Clients written against the Supabase API paths work after pointing the base URL at a project.
- Authorization stays in Postgres; the API cannot accidentally replace RLS with JS filtering.

Negative / deferred:

- No Realtime, Edge Functions, GraphQL, OAuth, MFA or image transforms.
- Storage access control is API-level rather than `storage.objects` RLS; public buckets are served
  by an explicit public-object route.
- PostgREST error codes (`PGRST116`, etc.) are approximated by the platform error envelope.
- A single API process is a shared failure domain compared with Supabase's isolated services.
