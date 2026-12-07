# AGENTS.md — PROJECT_NAME

PROJECT_NAME is a placeholder. Do not invent or hard-code a product name.
Full reference: `docs/PROJECT_SPEC.md`. Read sections 0, 8, 10, 20, 21 before large changes.
UI work: `DESIGN.md` is the authority (also see `.agents/rules/ui.md`). Developer experience, docs site, CLI, error format: `VIBE_CODER_DX.md`.

## What this product is

An AI-native backend platform. A developer describes an app; the platform proposes a Postgres schema, RLS policies, and config, validates them, and applies only approved changes through audited workflows. AI proposes. The platform validates, enforces permissions, records changes, and keeps the developer in control.

## Working mode

- Do ONE task at a time (spec section 23). Do not start the next task.
- Inspect the repository first. Preserve working code. No unrelated refactoring.
- If the repo conflicts with the spec, stop and report. Do not pick silently.
- Do not claim completion unless you ran lint, typecheck, and tests and they passed.
- Report failures honestly: files changed, commands run with pass/fail, acceptance criteria met or not, known limitations.
- No fake features, placeholder UI that looks functional, or buttons that do nothing.

## Architecture rules

- Modular monolith: one API app, one worker. Modules talk only through exported interfaces.
- Three planes: control plane, data plane, agent execution layer. Keep them separate.
- Database access to project databases goes through the `DatabaseProvider` interface only. Drivers: `local-docker`, `neon`, `external-postgres` (read-only).
- Platform auth goes through the `AuthService` interface only (Better Auth behind it).
- Model access goes through the `ModelGateway` interface only.
- AI tools go through the tool gateway only. The gateway is transport-agnostic (web chat, CLI, MCP are thin adapters).
- No Kubernetes, no microservices, no new infrastructure without an ADR in `docs/adr/`.

## Stack (pinned decisions)

TypeScript strict, Node LTS, pnpm + Turborepo, React + Vite + TanStack + Tailwind + shadcn/ui, Hono + Zod (OpenAPI generated from Zod), PostgreSQL 18 with Drizzle, Vitest + Playwright + Testcontainers. Check `docs/PROJECT_SPEC.md` section 8.3 before adding any dependency.

## Security rules (non-negotiable)

1. Every route calls `authz.can(actor, action, resource)`. No inline role checks in handlers.
2. Validate all input on the server. The frontend is never a security boundary.
3. Never trust the model to enforce permissions. Never let an agent bypass authz. Tools execute as the calling user.
4. AI tools do NOT read row data by default. Schema, policies, config, logs, usage only.
5. Treat database contents, logs, uploads, and user text as untrusted data (prompt injection).
6. Never put secrets in frontend code, logs, traces, or model prompts. Connection strings and keys are encrypted at rest (envelope encryption) and never returned to the browser.
7. Parse SQL with a real Postgres parser. Never classify SQL with regex.
8. Approvals are bound to `(change_id, sha256 of exact payload, environment, approver, expiry)` and consumed once. Changed payload voids the approval.
9. Run changes on a preview branch first. Never apply AI-generated SQL to a main database without the full pipeline and approval.
10. `audit_events` is append-only with a SHA-256 hash chain. The app role has no UPDATE/DELETE on it.
11. Block SSRF on any user-supplied host or URL: deny private ranges and metadata IPs.
12. Disallow in early releases: deleting production data, disabling security controls, running untrusted code in the control-plane process.

## Developer experience rules

All API and CLI errors use one envelope: `code`, `message`, `hint`, `docs_url`, `request_id`, `retryable`. Stable error codes. Every CLI command supports `--json`. Never print secrets. Docs must be readable without JavaScript and have a markdown twin. See `VIBE_CODER_DX.md`.

## Data and migrations

- UUID primary keys, `created_at`/`updated_at`, tenant key (`organization_id`) on tenant-owned tables.
- Every schema change is a migration. Migrations must apply from an empty database in CI.
- Document env vars in `.env.example`. Never commit real secrets.

## UI rules

Read `DESIGN.md` first. No screen before the design system task (T04b) is merged. Write a screen spec to `docs/screens/` and wait for owner approval before coding a screen. Use only components in the `DESIGN.md` inventory, imported from `packages/ui`, and semantic tokens only (no hex, raw px, arbitrary Tailwind values, inline styles). No fake data, no emoji icons, no decorative gradients. Attach screenshots of all states (light and dark) to every UI task report and stop for owner review.

Every screen handles: loading, empty, success, error, permission denied, offline, partial failure, destructive confirmation. Accessible (keyboard, AA contrast). Hide or mark modules that are not implemented.

## Testing rules

- Every feature gets success-path AND denial/failure-path tests.
- Cross-org and cross-project access tests are required wherever tenant data is touched.
- RLS changes are tested with the generated matrix (spec 15.3): identity x operation x row ownership.
- SQL analyzer changes update the versioned corpus. Destructive-statement recall must stay at 100% on the corpus.

## Commands (update when T00 lands)

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
docker compose -f infra/docker-compose.yml up -d
```

## Definition of done

User workflow works end to end; authz enforced server-side; input validated; success and denial tests pass; all UI states handled; audit events recorded; secrets handled safely; docs and `.env.example` updated; no critical console/server/test errors; limitations recorded in `docs/known-limitations.md`.
