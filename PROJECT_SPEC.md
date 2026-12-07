# PROJECT_NAME — AI-Native Backend Platform: Implementation Spec

> **Status:** Pre-development. Spec v2 (polished, fact-checked 2026-12-07).
> **Audience:** Antigravity (implementing agent) and the human owner reviewing its work.
> **Naming rule:** The product has no final name. Use `PROJECT_NAME` (and `project-name` for CLI/package placeholders) everywhere. Do not invent a name.
> **Companion files (read together):**
> - `AGENTS.md` — short standing rules, loaded automatically by Antigravity (repo root).
> - `DESIGN.md` — design tokens, component inventory, UI states, UI gates. **Authority for all UI work.**
> - `VIBE_CODER_DX.md` — onboarding, agent-facing surfaces, error format, docs and marketing site for AI-assisted developers.
> - `ui.md` — short UI rules for Antigravity (place at `.agents/rules/ui.md`).
> This file is the full reference. Where files disagree on UI, `DESIGN.md` wins; on developer experience, `VIBE_CODER_DX.md` wins; on everything else, this file wins.

---

## 0. How to use this document

1. Read sections 1, 3, 8, 10, 20, 21 before writing any code.
2. Build **one task at a time** from section 23. Never start the next task before the current one passes its acceptance criteria.
3. Anything marked **[DECIDED]** is a settled choice. Anything marked **[OPEN]** needs the owner's approval before it is built. Anything marked **[VERIFY]** must be re-checked against current primary docs at build time.
4. If this spec conflicts with the existing repository, inspect the repository, report the conflict, and stop. Do not silently pick a side.
5. The first task is **T00** (section 23.4).
6. **UI work is gated.** No screen is built before task T04b (design system foundation) is merged and the screen spec is approved. See `DESIGN.md`.
7. **Developer experience is part of the product,** not polish. Error envelope and request IDs ship with the first API routes. See `VIBE_CODER_DX.md`.

---

## 1. Executive summary

PROJECT_NAME is an **AI-native backend platform**: a developer describes an application, and the platform helps design the Postgres schema, access policies (RLS), APIs, and deployment configuration. It proposes changes, explains their impact, validates them, and applies only approved changes through audited workflows.

It is **not** a dashboard with a chatbot. It is a reliable backend platform where AI is a controlled operator.

**Product principle:** AI proposes and accelerates. The platform validates, enforces permissions, records changes, and keeps the developer in control. Permissions are enforced in code and infrastructure, never by prompting the model.

**Wedge (new in v2):** The market already has full backends (see section 3). PROJECT_NAME wins on one thing first: **backend changes that are safe by construction** — parsed SQL, tested RLS, previewed migrations, hash-bound approvals, tamper-evident audit. Breadth (storage, functions, realtime, BYOC) comes only after this core is trusted.

Two user groups: (1) developers who want a managed backend now; (2) developers and teams who want AI-assisted backend work while keeping control of infrastructure, data, security, and cost.

---

## 2. Problem

Developers assemble a database, auth, storage, APIs, functions, jobs, secrets, deployment, and access control from separate tools. This causes:

1. **Fragmentation** across dashboards, CLIs, config files, and cloud consoles.
2. **Security complexity.** One wrong RLS policy leaks customer data.
3. **Slow iteration.** A small change needs migration, policy, function, and deploy work.
4. **AI-generated code risk.** Agents write insecure SQL, over-permissive policies, broken migrations, and costly infrastructure.
5. **Lock-in.** Managed backends are convenient; some teams need their own cloud.
6. **Cost uncertainty.** Unbounded queries, functions, storage, and AI usage cause surprise bills.
7. **Operational burden.** Backups, rollback, observability, and environments consume product time.

---

## 3. Positioning, market reality, and wedge

### 3.1 Competitive landscape (verified 2026-12-07)

| Player | What it is | Relevance |
|---|---|---|
| Supabase | Postgres-based BaaS (auth, storage, realtime, functions, branching tied to Git) | Closest incumbent. Developers know its RLS model. |
| InsForge | Open-source (Apache-2.0), agent-native Supabase alternative; CLI + agent skills; Deno-based functions; YC-backed | Closest on the "agent-native" claim. |
| Neon (Databricks) | Serverless Postgres with instant branching; now also markets backend primitives: managed Better Auth, Data API, Functions, Object Storage, AI Gateway; has an Agent Plan for platforms that provision many databases | Both a **potential infrastructure provider** and a **competitor**. |
| Firebase, Appwrite, Convex | Other BaaS options | Context only. |

**Consequences for this project**

- Do not claim "unique". The spec's own differentiation rule ("do not claim every capability is unique") stands.
- Do not compete on breadth. A small team cannot out-build Supabase on features.
- Compete on **verifiable safety and agent-operability**: every AI change is parsed, tested, previewed, approved by hash, and audited.
- Treat Neon as a replaceable provider behind an interface, not a foundation (section 8.3).

### 3.2 Differentiators (ordered by build priority)

1. **Tested RLS and the Security Guardian** — static lint plus identity-impersonation tests for every policy.
2. **Safe migration pipeline** — real SQL parsing, destructive-change detection, preview apply, hash-bound approval.
3. **Scoped agent tool gateway** — typed tools, server-side authz, budgets, full traces, transport-agnostic (web chat now, MCP/CLI next).
4. **Auditability and rollback** — tamper-evident audit log, migration history, restore paths.
5. **Cost controls** — only advertise caps the system can enforce.
6. **BYOC** — later; keep the control-plane/data-plane split clean so it stays possible.

### 3.3 Low-risk entry product (new suggestion)

**"Connect an existing Postgres/Supabase database (read-only) and get an RLS audit."** This needs no provisioning, proves the Guardian's value on day one, and is a natural free funnel into the full platform. Build it as the first user-visible capability (task T10) via the `external-postgres` provider.

---

## 4. Target users and jobs

**Primary:** solo developers building SaaS, indie hackers and founders, full-stack developers, developers using AI coding agents, small teams needing a managed backend.
**Secondary:** agencies with many client apps, BYOC-seeking teams, platform engineers, AI-app prototypers.

**Jobs to be done**

- "Create a backend for this application idea."
- "Add authentication and restrict each user to their own records."
- "Review these RLS policies for data leaks."
- "Create a safe preview environment for this feature."
- "Roll back the last migration safely."
- "Tell me why my backend costs increased."
- "Deploy this backend into my AWS account." (later)

---

## 5. Scope

### 5.1 Modules and priorities

| Module | Purpose | Priority |
|---|---|---|
| Organizations, projects, RBAC | Team and access boundaries | P0 |
| PostgreSQL project databases | Primary relational store | P0 |
| Platform authentication | Sign-in for PROJECT_NAME users | P0 |
| Authorization / RLS tooling (Guardian) | Policy inspection, linting, simulation | P0 |
| Migration pipeline | Validated, previewed, approved schema changes | P0 |
| AI backend assistant | Plan and propose changes | P0 |
| Audit log | Tamper-evident record of sensitive actions | P0 |
| Secrets and environments | Safe configuration | P0 |
| Data API (REST) | App access to tables | P1 [OPEN: D4] |
| Project end-user auth (hosted) | Auth for customers' apps | P1 |
| Usage and cost dashboard | Consumption and limits | P1 |
| Database branching / previews | Isolated change environments | P1 (provider-backed) |
| Storage | Files, signed URLs | P1 |
| Serverless functions | Custom backend logic | P2 |
| Background jobs / queues | Async and scheduled work | P2 |
| Realtime | Authorized change subscriptions | P2 |
| MCP server + CLI + SDK | Agent and developer access | P1 (thin adapters over the tool gateway) |
| BYOC | Customer-cloud data plane | P3 |
| Automated RAG | Ingest and vector search | P3 |

Change from v1: branching moved up (providers supply it), MCP/CLI moved up (they are thin adapters over the same tool gateway the AI uses), BYOC and RAG moved down.

### 5.2 Non-goals for the first release

- A replacement for every AWS service, or a general cloud provider
- A visual no-code app builder
- An agent that modifies production without approval
- A proprietary database engine
- Multi-cloud orchestration
- An integrations marketplace
- Hosted functions, realtime, jobs, RAG, BYOC (all after MVP)

---

## 6. Core user experience

### 6.1 Onboarding

1. Create account → create or join organization → create project.
2. Pick a database source: **new managed database** (default) or **connect existing Postgres (read-only audit)**.
3. Platform provisions resources and shows what is being created, in which region, and under which limits.
4. Land on project overview with setup status.
5. Use dashboard, CLI/API, or the AI assistant.

### 6.2 AI backend creation workflow

Example request: *"Student marketplace. Users sign up, publish notes, purchase notes, download files after payment. Sellers manage their own listings."*

1. Parse into entities, relationships, roles, workflows.
2. Present proposed architecture.
3. Propose schema.
4. Identify roles and ownership rules.
5. Generate RLS policies with plain-language explanations.
6. Identify functions and integrations needed.
7. Run static checks and policy tests.
8. Show change plan and risk summary.
9. Ask for approval.
10. Apply to a **preview** environment.
11. Run verification tests.
12. Show results, generated API docs, next steps. Promotion to the main database is a separate, approved step.

### 6.3 Change state machine

Every AI-generated or user-submitted change has exactly one state:

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> AwaitingApproval: validations pass
    Draft --> Failed: validations fail
    AwaitingApproval --> Approved: approver confirms (hash-bound)
    AwaitingApproval --> Draft: edited (new hash, approval void)
    AwaitingApproval --> Cancelled: cancelled or expired
    Approved --> Applying
    Applying --> Validating
    Validating --> Successful
    Validating --> Failed
    Failed --> RolledBack: rollback executed
    Successful --> RolledBack: user-requested rollback
    RolledBack --> [*]
    Successful --> [*]
    Cancelled --> [*]
```

The user can inspect: what changes, why, destructive or not, which environment, how to undo it, validation results.

**Approval binding rule (new):** an approval is bound to `(change_id, sha256 of exact SQL/policy payload, target environment, approver, expiry)`. If any part changes, the approval is void. This closes the "approve one thing, execute another" gap.

---

## 7. Functional requirements

### 7.1 Organizations, projects, access

- Users create/join organizations; organizations hold projects; projects have environments.
- Roles: Owner, Admin, Developer, Viewer. **MVP uses organization-level roles only**; project-level overrides come later.
- Secure invitation flow (single-use, expiring tokens, hashed at rest).
- All authorization is server-side through one module (`authz.can(actor, action, resource)`). No inline role checks in route handlers.
- Project API keys: shown once, stored as hash plus visible prefix, scoped, rotatable, revocable.
- Membership changes are audited.

**Acceptance:** no access outside membership; Viewer cannot write; removed member loses access immediately; cross-org access denied and tested.

### 7.2 PostgreSQL project databases

- Postgres is the only database. **Pin PostgreSQL 18** for the control plane and project databases. PostgreSQL 19 was released 2026-11-19; adopt it only after the chosen provider supports it and the test suite passes. [VERIFY]
- Isolation: **one provider project per PROJECT_NAME project** (separate compute and storage), not shared schemas. [DECIDED, see 8.3]
- Schema inspection, table browser, SQL editor with permission tiers, migrations and history, indexes/constraints/views, extension allowlist, backups and restore, query logs, connection pooling.
- Connection strings are secrets: never logged, never sent to the browser, never given to the model.

**Migration pipeline (all steps enforced in code):**

1. Receive or generate migration.
2. **Parse with a real Postgres parser** (libpg_query-based; not regex). Classify each statement.
3. Detect destructive operations (DROP, TRUNCATE, DELETE/UPDATE without WHERE, column type narrowing, ALTER that rewrites large tables, disabling RLS, privilege grants to PUBLIC/anon).
4. Run syntax, policy, and extension-allowlist checks.
5. Apply to a preview branch; run tests, including the RLS matrix (15.3).
6. Require explicit, hash-bound approval for the main database.
7. Apply; record migration ID, SQL hash, actor, time, result.
8. Provide a rollback or restore path; if a safe down-migration cannot be generated, say so before approval.

Never run arbitrary AI-generated SQL against a main/production database without this process.

### 7.3 Authentication — two separate systems

The v1 spec merged these. They are different products with different trust boundaries.

**A. Platform auth (control plane): users of PROJECT_NAME itself**
- Email/password, email verification, password reset, sessions, secure sign-out, profile.
- Later: OAuth, magic links, passkeys, MFA, SSO.
- **[DECIDED]** Use Better Auth (MIT, TypeScript) behind an `AuthService` interface. Do not write cryptography. Lucia is deprecated; Auth.js has merged into Better Auth. Note: Vercel announced acquiring Better Auth on 2026-07-07; keep the interface thin so it is replaceable. [VERIFY license and roadmap at T02]
- Rate-limit and lock out brute force; modern password hashing (argon2id or scrypt); signing keys server-side only with rotation.

**B. Project end-user auth (data plane): users of the customer's app**
- Per-project issuer, per-project signing keys, JWKS endpoint, short-lived access tokens.
- RLS reads identity from verified JWT claims set per transaction (pattern in 15.3).
- **MVP:** support a documented claims convention and test identities for simulation; do not host end-user auth yet. **[OPEN: D5]** build hosted end-user auth in-house on Better Auth vs integrate a provider, decided before Phase 2.
- Service-role credentials are separate from user tokens and never reach browsers.

### 7.4 Authorization, RLS, and the Security Guardian

RLS is a core product capability.

- Enable RLS by default on application tables; provide ownership/tenant/role templates; generate policies from explicit requirements; explain each in plain language.
- Static lint plus **test identities and a generated test matrix** (15.3). A policy that compiles is not a policy that is secure.

**Guardian lint rules (initial set)**

| Rule | Severity |
|---|---|
| RLS disabled on a table exposed to app roles | Critical |
| Policy with `USING (true)` / `WITH CHECK (true)` for non-service roles | Critical |
| INSERT/UPDATE policy missing `WITH CHECK` | High |
| UPDATE policy without a matching SELECT policy (silent no-op or leak) | Medium |
| View bypassing RLS (missing `security_invoker`) | High |
| `SECURITY DEFINER` function with mutable `search_path` | High |
| Grants to `PUBLIC` or anon on sensitive tables | High |
| Policy keyed on user-editable claims (e.g. user metadata) | High |
| Tables owned by the app role without `FORCE ROW LEVEL SECURITY` where needed | Medium |
| Public storage buckets (once storage exists) | High |
| RLS enabled with no policies (deny-all; confirm intent) | Info |

The rule list is general Postgres security knowledge, not sourced from a single document. Treat it as a starting set and extend it from real findings.

**Finding fields:** severity (Critical/High/Medium/Low/Info), resource, explanation, evidence, remediation, safe-to-automate flag, verification status.
Automated fixes are previewed and approved; the Guardian never silently rewrites main-database policies.

### 7.5 API layer

- Secure REST with generated OpenAPI docs, pagination, filtering, sorting, validation, consistent errors, versioning, rate and size limits.
- **[OPEN: D4]** Data API approach: (a) PostgREST-style gateway that switches DB role per request and relies on RLS; (b) in-house generated API in the modular monolith; (c) provider Data API. **Default recommendation:** spike (a) vs (b) in the Phase 2 first week; ship neither in MVP-0.
- Never emit database credentials or privileged keys into generated frontend code.

### 7.6 Object storage (P1)

Private by default; signed URLs with expiry; size and content-type limits; ownership metadata; usage visibility. S3-compatible API. Later: transformations, resumable uploads, lifecycle, CDN, malware scanning.

### 7.7 Serverless functions (P2)

Versioned deploys, per-environment secrets, logs, time/memory limits, local test invoke, rollback.
**Never run untrusted code in the control-plane process or a shared-kernel container.** Use a hardware-isolated or V8-isolate runtime. Options: Firecracker microVMs (dedicated kernel per workload, needs KVM) or gVisor (user-space kernel, no KVM needed), or V8 isolates/Deno for JS-only functions. Decide in an ADR before Phase 5. [OPEN: D6]

### 7.8 Background jobs (P2)

Lifecycle: queued, running, succeeded, failed, cancelled, dead-lettered. Retries, delayed/scheduled jobs, idempotency keys, concurrency limits, logs. Start on the control-plane Postgres (pg-boss or Graphile Worker); dedicated queue later only if measured need.

### 7.9 Realtime (P2)

Must use the same authorization model as the API and database. Channel access controls, connection quotas, defined delivery semantics, reconnection behavior.

### 7.10 AI Backend Engineer

**Capabilities:** understand app descriptions; inspect schema/config; propose schemas, migrations, policies, APIs; explain trade-offs; review SQL; detect security mistakes; generate tests; diagnose logs; summarize usage; produce a structured change plan; execute approved operations through scoped tools.

**Tool gateway design**

- The model never receives connection strings, root credentials, shell, or cloud credentials.
- Tools are typed (Zod schemas), validated server-side, and executed **as the calling user** with that user's permissions.
- The gateway is **transport-agnostic**: the in-app chat, the CLI, and the MCP server are thin adapters over the same gateway.
- **Row data is off-limits to AI tools by default.** Schema, policies, config, usage, and logs only. Row access is an explicit, per-session, user-granted capability with redaction. This avoids the "private data + untrusted content + outbound channel" trap behind many agent data leaks.

Initial tools (names illustrative):

| Tool | Risk class |
|---|---|
| `project.get`, `schema.inspect`, `policy.inspect`, `logs.query`, `usage.get`, `deployment.get_status` | Read-only |
| `schema.propose_migration`, `policy.propose`, `function.create_draft` | Low (draft only) |
| `migration.validate`, `policy.simulate` | Low (runs on preview/sandbox) |
| `migration.apply_to_preview`, `function.deploy_to_preview` | Medium |
| `migration.promote`, policy change on main, `deployment.apply` | High (approval required) |
| Delete production data, disable security controls | Critical (disallowed in early releases) |

**Agent execution lifecycle:** receive → retrieve minimal context → classify action → structured plan → identify tools and permissions → validate args → request approval if required → execute in preview/sandbox → verify → audit event → explain outcome and remaining risks.

**Reliability rules**

- Treat database contents, logs, uploads, and user-generated text as untrusted data; defend against prompt injection in retrieved content.
- Validate all tool inputs server-side; enforce permissions outside the model.
- Timeouts, token budgets, tool-call budgets, cancellation.
- Idempotent retries where possible.
- Store traces with redaction; define retention (default 30 days for traces, audit events longer). [OPEN: D12]
- Never tell the user an operation succeeded until the platform confirms it.

### 7.11 Database branching and previews

- Branches have an owner, lifecycle, and TTL with automatic cleanup.
- Preview credentials cannot reach the main database.
- Promotion uses reviewed migrations, never blind replacement.
- Production data in previews is masked or avoided (default: schema-only branches).
- **Provider note:** Neon includes copy-on-write branching on all plans; Supabase branching is Git-driven and starts from an empty database plus migrations and seed. Pick per preview needs. [VERIFY at T06]

### 7.12 Cost controller and usage limits

- Usage by project and resource, current and historical; soft budget alerts; hard quotas only where enforceable; AI token and tool limits; function and storage limits; spike detection; likely-cause explanations.
- Metrics: DB storage, DB compute, connections, API requests, function invocations/duration, storage, egress, realtime connections, AI tokens and cost, job volume.
- Do not advertise hard caps the system cannot enforce. Label estimated vs billed.

### 7.13 BYOC (P3)

Control plane stays hosted (orgs, dashboard, AI orchestration, billing, deployment metadata, audit/policy). Customer data plane holds Postgres, storage, functions/jobs, application data, secrets, network boundaries. Requires explicit authorization, least-privilege cloud roles, infrastructure-as-code (OpenTofu/Terraform), upgrade/rollback, export and deprovisioning, and documented control-plane residency. Initial target AWS. Do not compromise the managed product to build it early.

### 7.14 Automated RAG (P3)

Explicit user-configured ingestion only. Configurable chunking, metadata filters, source tracking, re-index, deletion propagation, tenant isolation, embedding-provider abstraction, cost visibility.

---

## 8. Architecture

### 8.1 Three planes

1. **Control plane:** accounts, orgs, projects, orchestration, billing, audit, resource metadata, dashboard API.
2. **Data plane:** project databases, storage, functions, queues, realtime, app-facing APIs.
3. **Agent execution layer:** planner, risk classifier, tool gateway, validators, approvals, sandboxed execution, traces.

### 8.2 Logical architecture

```mermaid
flowchart TB
    U[Developer / Team] --> WEB[Web Dashboard]
    U --> CLI[CLI / SDK]
    AGENT[External coding agent] --> MCP[MCP adapter]
    WEB --> API[Control Plane API]
    CLI --> API
    MCP --> GW

    subgraph CP[Control Plane - modular monolith]
        API --> AUTHZ[authz module]
        API --> ORG[orgs / projects]
        API --> AUDIT[audit - hash chained]
        API --> USAGE[usage]
        API --> PLAN[planner + risk classifier]
        PLAN --> GW[Tool Gateway]
        GW --> VALID[SQL analyzer + Guardian + policy engine]
        VALID --> APPR[Approval workflow - hash bound]
        WORKER[Worker: jobs and executions] 
        APPR --> WORKER
    end

    MODEL[Model Gateway] --- PLAN
    WORKER --> PROV[DatabaseProvider interface]
    PROV --> LOCAL[local-docker driver]
    PROV --> NEON[neon driver]
    PROV --> EXT[external-postgres driver - read-only]
    PROV --> PDB[(Project Postgres: main + preview branches)]
    CPDB[(Control-plane Postgres)] --- CP
    PDB --> OBS[Logs / metrics / traces]
    CP --> OBS
```

### 8.3 Stack decisions (ADR summary)

Full ADRs go in `docs/adr/`. Each row: decision, alternatives, rationale, risk.

| Layer | Decision | Alternatives | Why | Risk / lock-in |
|---|---|---|---|---|
| Language/runtime | **TypeScript (strict), Node.js LTS** | Go, Python | One language across web, API, SDK, CLI, contracts; strong ecosystem | Node CPU limits; acceptable for control plane |
| Monorepo | **pnpm workspaces + Turborepo** | Nx, single package | Simple, fast, typed shared packages | Low |
| Frontend | **React + Vite + TanStack Router/Query + Tailwind + shadcn/ui** | Next.js | Dashboard is behind login; SPA is simpler; marketing site is a separate static site (Astro) | Low |
| API framework | **Hono** (with Zod + OpenAPI generation) | Fastify, NestJS | Small, typed, fast; contracts-first | Smaller ecosystem than Fastify |
| Control-plane DB | **PostgreSQL 18, Drizzle ORM + SQL migrations** | Prisma, raw SQL | Type-safe, SQL-transparent | Low |
| Platform auth | **Better Auth** behind `AuthService` | Clerk, Keycloak, Logto, SuperTokens | Self-hosted, MIT, TypeScript-native | Vendor-concentration (Vercel acquisition); mitigated by interface |
| Project DB isolation | **One Neon project per project** via `DatabaseProvider`; `local-docker` for dev/tests; `external-postgres` read-only | Self-managed Postgres/Aurora per project; shared cluster | Strongest isolation without building it; branching built in | Provider dependency and competition. Verify platform terms (Neon markets an Agent Plan for platforms). **[OPEN: D2]** |
| SQL analysis | **libpg_query-based parser** | Regex, ad-hoc | Only real parsing is trustworthy for classification | Low |
| Queue/workflows | **pg-boss or Graphile Worker** on control-plane Postgres; agent runs as a DB-backed state machine | Redis/BullMQ, Temporal | One datastore to operate | Revisit if long-running workflows multiply |
| Secrets | **Envelope encryption: per-secret data keys wrapped by a KMS key** (local dev: libsodium + env master key) | Vault, Infisical | Low ops, standard pattern | KMS dependency; interface keeps it swappable |
| Model access | **`ModelGateway` interface** (Vercel AI SDK adapter first) with Zod-validated structured output | Direct provider SDKs | Provider-agnostic; budgets and tracing in one place | Low |
| Observability | **OpenTelemetry + structured JSON logs + Sentry** | Datadog, Grafana stack | Portable | Low |
| Hosting (control plane) | **Single containerized deploy (Fly.io, Railway, or AWS ECS)** plus managed Postgres | Kubernetes | Lowest cost, lowest ops. No Kubernetes. | Low |
| IaC | **Docker Compose for local; OpenTofu/Terraform for cloud** | Pulumi, CDK | Standard; needed for BYOC | Low |
| API contract | **OpenAPI generated from Zod; typed SDK generated from it** | Hand-written SDK | Contract is source of truth | Low |
| Testing | **Vitest, Playwright, pgTAP or SQL-driven RLS tests, Testcontainers** | Jest, Cypress | Fast, real Postgres in tests | Low |

### 8.4 Modular monolith boundaries

One deployable API plus one worker. Code organized by domain with explicit interfaces so security-sensitive modules can be extracted later:
`identity`, `orgs`, `projects`, `authz`, `db-management`, `sql-analyzer`, `guardian`, `migrations`, `approvals`, `agent`, `tool-gateway`, `audit`, `usage`, `provisioning`, `secrets`.

**Rule:** modules talk through exported interfaces only; no module imports another module's internals.

---

## 9. Data model

UUIDs everywhere (PostgreSQL 18 provides `uuidv7()`; verify at T01). `created_at`/`updated_at` on every table. Tenant key (`organization_id`) on every tenant-owned row, enforced in the service layer and by Postgres RLS on control-plane tables as defense in depth.

```mermaid
erDiagram
    organizations ||--o{ memberships : has
    users ||--o{ memberships : joins
    organizations ||--o{ projects : owns
    projects ||--o{ environments : has
    environments ||--|| project_databases : backed_by
    projects ||--o{ api_keys : issues
    projects ||--o{ secret_refs : stores
    environments ||--o{ migrations : records
    migrations ||--o{ approval_requests : requires
    projects ||--o{ agent_sessions : runs
    agent_sessions ||--o{ agent_runs : contains
    agent_runs ||--o{ agent_tool_calls : logs
    agent_runs ||--o{ change_plans : produces
    change_plans ||--o{ approval_requests : requires
    projects ||--o{ security_findings : has
    projects ||--o{ usage_events : meters
    organizations ||--o{ audit_events : records
```

**Core tables (MVP):** `users` (managed by auth library), `organizations`, `memberships(role)`, `invitations`, `projects`, `environments(kind: main|preview)`, `project_databases(provider, provider_ref, region, pg_version, status)`, `secret_refs(kms_key_id, ciphertext, metadata)`, `api_keys(prefix, hash, scopes, last_used_at, revoked_at)`, `migrations(sql_hash, classification, status, applied_by, applied_at)`, `change_plans`, `approval_requests(change_id, payload_sha256, environment, approver, expires_at, consumed_at)`, `agent_sessions`, `agent_runs`, `agent_tool_calls(args_redacted, result_redacted, status, duration)`, `security_findings`, `audit_events`, `usage_events`.

**Rules**

- Secret values are never stored in ordinary tables; store only references and metadata.
- `audit_events` is append-only: no UPDATE/DELETE grants to the app role, and each row stores `prev_hash` and `row_hash` (SHA-256 chain) so tampering is detectable. A scheduled verifier job checks the chain.
- Retention: define per table (traces shorter than audit). Soft delete only where legally and operationally appropriate.
- Never log raw credentials.

---

## 10. Security architecture

### 10.1 Principles

Least privilege · secure by default · defense in depth · tenant isolation · explicit approval for high-risk actions · secrets never reach clients or prompts unnecessarily · auditable operations · safe failure · data minimization.

### 10.2 Required controls

Strong platform authentication; RBAC; org/project isolation; server-side authz on every route; TLS in transit; encryption at rest via infrastructure; secret management and rotation; rate limiting; request validation; CSRF protection where cookies are used; strict CORS; dependency, container, and secret scanning in CI; audit events; backup and restore testing; secure CI/CD; abuse and anomaly monitoring.

### 10.3 Threat model (starting table, expand in `docs/security/threat-model.md` at T00/T16)

| Threat | Attack path | Prevention (enforced in) | Detection | Recovery |
|---|---|---|---|---|
| Cross-tenant data access | Forged or guessed IDs in API calls | `authz.can` on every handler; org-scoped queries; RLS on control-plane tables (code + DB) | Cross-tenant tests in CI; audit anomalies | Revoke sessions, patch, notify |
| Leaked API key | Key in repo or logs | Hash-only storage, prefix display, scopes, rotation, secret scanning | Use from unusual IP, last_used alerts | Revoke and rotate |
| Prompt injection via project data | Malicious text in a table, log, or file steers the agent | Row data off-limits to tools by default; tool gateway checks permissions outside the model; untrusted-content labeling; budgets | Trace review; blocked-call metrics | Revoke session, review changes |
| Malicious or destructive SQL | Agent or user submits DROP, privilege grants, extension abuse | Real SQL parser, destructive classification, extension allowlist, preview-first, hash-bound approval | Audit and classification logs | Restore from backup or branch |
| Approval TOCTOU | Approve payload A, execute payload B | Approval bound to payload hash, environment, expiry; one-time consumption | Hash mismatch rejections | n/a (blocked) |
| Privilege escalation | Viewer calls write endpoint; model calls tool beyond caller | Central authz, tool gateway executes as caller, role tests | Denied-action metrics | Patch, review audit |
| Preview reaches production | Shared credentials | Separate provider branch, separate credentials, network scope | Connection audit | Rotate credentials |
| SSRF | User-supplied URLs (webhooks, external DB host) | Egress allowlist, block private ranges and metadata IPs, DNS-rebinding checks | Egress logs | Patch |
| Connection-string theft | Secret in logs or response | Envelope encryption, redaction in logs and traces, never returned to browser or model | Secret scanners, log scans | Rotate |
| Function sandbox escape (later) | Untrusted code reaches host kernel | MicroVM or isolate runtime, no shared-kernel containers | Runtime alerts | Isolate host, rotate |
| Resource exhaustion / cost abuse | Heavy queries, token floods | Rate limits, quotas, token and tool budgets, timeouts | Spike alerts | Throttle, suspend |
| Audit tampering | Edit or delete audit rows | Append-only grants, hash chain, verifier job | Chain verification failure | Restore from backup, investigate |
| Supply-chain compromise | Malicious dependency | Lockfile, pinned versions, Renovate with delay, SCA scanning | CI alerts | Pin, revert |
| MCP misuse | Token replay or wrong audience | OAuth 2.1 resource-server model, audience-bound tokens, per-tool scopes (see 11.3) | Auth failure logs | Revoke tokens |

### 10.4 What is enforced where (rule for Antigravity)

Every control in 10.2 and 10.3 must have a named enforcement point in code or infrastructure. A control that exists only in a prompt or a comment does not count.

---

## 11. Developer experience

Interfaces: web dashboard, CLI, TypeScript SDK, REST API, OpenAPI docs, MCP server, Git-based config.

### 11.1 CLI (illustrative)

```bash
project-name login
project-name projects create
project-name db inspect
project-name db migration create
project-name db migration validate
project-name db migration apply --environment preview
project-name guardian audit --connection-env DATABASE_URL
project-name logs
project-name status
```

### 11.2 Agent-native interfaces: CLI + skills + MCP

Full requirements (golden path, `llms.txt`, markdown docs mirror, prompt library, error envelope, client-key scanner) are in `VIBE_CODER_DX.md`. That file is binding.

The agent-native backend category has found that large MCP tool payloads bloat agent context; competing platforms lean on a CLI plus agent "skills" for that reason. PROJECT_NAME should:

- Keep the tool surface **small and structured**, with compact responses.
- Ship a **CLI and a `SKILL.md`** for coding agents alongside the MCP server.
- Implement all three as adapters over one tool gateway.

### 11.3 MCP security requirements

Based on the MCP specification revision 2026-07-28 (re-verify at build time):

- The MCP server is an **OAuth 2.1 resource server**, not an authorization server.
- Implement OAuth 2.0 Protected Resource Metadata (RFC 9728) so clients can discover the authorization server.
- Require audience-bound tokens (Resource Indicators, RFC 8707); the server must reject tokens not issued for it.
- No token passthrough to other services.
- Scope tools to a project and environment; separate read-only scopes from write scopes.
- Approvals for high-risk tools, server-side argument validation, rate limits, invocation logging, structured errors.
- Never expose root credentials.

---

## 12. Dashboard and UI/UX

> **Binding detail lives in `DESIGN.md`:** tokens, component inventory (a component not listed does not exist), state contract, banned patterns, accessibility, performance budgets, automated UI gates, and the screen-spec-first process. The summary below is context only.

**Direction:** trustworthy, focused, fast, technical. Dense but readable. Not a generic chatbot template. Do not copy another product's interface.

**Principles:** clear hierarchy; consistent spacing and type; strong empty states; useful loading and error states; accessible contrast (WCAG AA); keyboard friendly; responsive; minimal gradients and animation; destructive actions visually separated from safe ones.

**Navigation (show only implemented modules; mark others "Coming soon" or hide):** Overview, AI Engineer, Database, Authentication, API, Storage, Functions, Jobs, Realtime, Security, Usage, Logs, Settings.

**Core screens**

- Marketing site (static): positioning, capabilities, architecture, pricing placeholder, docs, sign in.
- Auth: sign up, sign in, reset, verify.
- Organization: projects, members, usage overview.
- Project overview: environment status, resource health, recent activity, quick actions, AI entry point.
- AI Engineer: conversation and task history, project context, proposed plan, tool timeline, approval controls, validation results.
- Database: tables, schema, SQL editor, migrations, query insights.
- Security: findings, policy editor, policy simulator, remediation workflow.
- Usage: metrics, budgets, alerts, breakdown.
- Settings: project config, environments, API keys, secret references, members, audit log.

**Every screen handles:** loading, empty, success, error, permission denied, offline, partial failure, destructive confirmation.

---

## 13. API and integration standards

Version public APIs (`/v1`); publish OpenAPI; consistent envelopes; stable error codes (machine-readable `code`, human `message`, `request_id`); server-side validation; cursor pagination; idempotency keys on retryable writes; request IDs for tracing; documented rate limits; signed webhooks with replay protection, delivery logs and retry controls.

Example events: `project.created`, `database.ready`, `migration.applied`, `function.deployed`, `security.finding.created`, `deployment.completed`, `usage.threshold_reached`.

---

## 14. Reliability and operations

Health checks; structured logs with correlation IDs; metrics (latency, errors, throughput, saturation); tracing across control-plane operations; alerting; automated backups with **tested restores**; documented recovery procedures; deployment rollback; migration rollback strategy; queue retry and dead-letter; graceful shutdown; overload protection. Do not publish uptime promises until measured.

---

## 15. Testing strategy

### 15.1 Layers

- **Unit:** permission evaluation, SQL classification, risk classification, quota math, validation.
- **Integration (real Postgres via Testcontainers):** provisioning, auth, RLS enforcement, audit creation, tool execution, usage metering.
- **Security:** cross-tenant, unauthorized project access, privilege escalation, SQL injection, prompt injection, secret leakage, unsafe-migration detection, rate-limit bypass, MCP permission boundaries.
- **End-to-end (Playwright):** sign up → create project → create table → generate and validate RLS → apply to preview → approve → promote → review audit.

Every feature needs success-path tests **and** denial/failure-path tests.

### 15.2 SQL analyzer corpus

Maintain a versioned corpus of SQL statements with expected classification (safe, risky, destructive, forbidden). Add every real-world miss to the corpus. The analyzer's recall on destructive operations is a release gate.

### 15.3 RLS test method

For each RLS-enabled table, generate a matrix:

`identity {user A, user B, user in another tenant, anonymous, service role}` × `operation {select, insert, update, delete}` × `row ownership {own, other user's, other tenant's}`.

Execute inside a transaction that sets the role and verified claims for that identity, then rolls back:

```sql
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"<user-uuid>","role":"authenticated"}', true);
-- run the operation under test, assert row counts / errors
ROLLBACK;
```

Expected outcomes come from the declared policy intent (the user's requirement), not from the policy's own SQL, so a wrong policy fails the test. Report allowed and denied paths separately.

---

## 16. Roadmap (revised)

| Phase | Goal | Exit criteria |
|---|---|---|
| 0 Design | ADRs, threat model, data model, cost estimate, MVP freeze | Owner approves open decisions D1–D12; no unresolved critical security design issue |
| 1 Foundation | Monorepo, API, web shell, platform auth, orgs/projects/RBAC, audit, CI | Users sign up and create a project; boundaries tested; no secrets in browser; CI green |
| 2 Database core | Provider interface, provisioning, schema inspection, SQL analyzer, migration pipeline, secrets | Create/inspect a DB; migrations validated, versioned, previewed, hash-approved; destructive actions guarded |
| 3 Security Guardian | RLS inspector, lint rules, templates, simulator, findings, **connect-existing-DB audit** | Cross-user and cross-tenant tests pass; findings have evidence and remediation; no auto-change to main without approval |
| 4 AI Backend Engineer | Model gateway, planner, tool gateway, approvals, preview execution, traces, cancellation; thin MCP/CLI adapters | AI proposes a change; cannot exceed caller permissions; high-risk needs approval; all tool calls audited; real results reported |
| 5 Data API, storage, usage | Data API decision shipped, storage, signed URLs, metering, budgets | Private files stay private; usage reconciles with provider metrics |
| 6 Functions, jobs, realtime, RAG | Sandboxed functions first | Limits enforced; sandbox ADR implemented |
| 7 BYOC | After managed platform is stable | Least-privilege provisioning, IaC, upgrade and rollback, export and deprovision |

---

## 17. MVP definition (frozen)

The v1 MVP list had 11 items, which is too wide for a small team. v2 splits it.

### MVP-0 — the vertical slice (target: 4–6 weeks of focused work)

Prove the core loop end to end, with real behavior, no placeholders:

1. Platform accounts, organizations, projects, RBAC (Owner/Admin/Developer/Viewer)
2. Project database via `DatabaseProvider` (`local-docker` + `neon`) and **connect-existing Postgres (read-only)**
3. Schema and table inspection
4. SQL analyzer + migration pipeline (validate → preview → hash-bound approval → apply → history)
5. Guardian v0: RLS inspector, lint rules, templates, policy simulator with generated test matrix
6. AI assistant that **proposes** schema and policy changes through the tool gateway (read-only and draft tools only), with approval-gated preview execution
7. Audit log (hash-chained) and basic project status/logs

**MVP-0 acceptance:** a user describes the student-marketplace app; the system produces a schema and RLS policies; the Guardian lints and tests them (denied and allowed paths); the user approves by hash; the change applies to a preview branch; verification results are shown; the audit log records every step; a tampered approval payload is rejected.

### MVP-1 (after MVP-0 is trusted)

Promotion to the main database, Data API decision shipped, project end-user auth decision shipped, usage dashboard, minimal read-only MCP and CLI, storage.

### Explicitly excluded from MVP-0 and MVP-1

BYOC, multi-cloud, functions, jobs, realtime, RAG, complex billing, SSO, integrations marketplace, hosted end-user auth (unless D5 is resolved early).

A polished, secure MVP beats a broad collection of incomplete modules.

---

## 18. Pricing and cost model (hypotheses only)

Do not finalize pricing until costs are measured.

**Plans (hypotheses):** Free/Developer; Pro; Team; BYOC/Enterprise. Separate: platform subscription, infrastructure consumption, AI consumption, premium features. No unlimited-usage claims.

**Cost per active project per month** = provider database compute-hours × rate + provider storage + AI tokens × model price × tasks + control-plane hosting share + email and monitoring share.

**Reference data (third-party capture, November 2026; [VERIFY] on neon.com/pricing before relying):** Neon Free plan includes 100 projects with 1 GB storage and 100 CU-hours each, scale-to-zero after 5 minutes; paid plans are usage-based (Launch about $0.106 per CU-hour, Scale about $0.222 per CU-hour). Branching is included on all plans.

Build a metering spreadsheet in Phase 0 using these inputs and real measurements from the prototype. Track **AI cost per successful task** from the first AI release.

---

## 19. Product metrics

**Activation:** time from sign-up to first working project; to first DB operation; to first authenticated API request.
**AI quality:** plan acceptance rate; tool success rate; validation failure rate; user correction rate; unsafe-action prevention rate.
**Reliability:** provisioning success rate; API error rate; recovery time; backup restore success.
**Security:** critical findings; time to remediate; cross-tenant test pass rate; share of main-database changes with audit records.
**Business:** active projects; weekly active developers; retention; paid conversion; infrastructure cost per active project; AI cost per successful task.

Do not optimize for message or tool-call counts. Optimize for safe, successful developer outcomes.

---

## 20. Engineering rules (also in AGENTS.md)

1. Inspect the repository before changing files.
2. Do not overwrite existing code or config without understanding it.
3. Do not assume a stack if the repo already established one.
4. One milestone, one task at a time. No unrelated refactoring.
5. Keep frontend, backend, database, and infrastructure boundaries clear.
6. Typed contracts between modules (Zod → OpenAPI → generated SDK).
7. Validate all input server-side.
8. Never put privileged secrets in frontend code, logs, or model prompts.
9. Never trust the model to enforce permissions; never let an agent bypass authz.
10. Add tests with every feature, including denial paths.
11. Run lint, type checks, unit and relevant integration tests before declaring completion.
12. Document env vars in `.env.example`; never commit real secrets.
13. Use migrations for every schema change.
14. Add loading, empty, error, permission-denied states to every screen.
15. No fake functionality or buttons that do nothing.
16. Do not claim completion unless it works end to end and you ran the checks.
17. Document setup and architecture decisions (ADRs).
18. Prefer maintainable code over clever abstractions.
19. Record limitations and technical debt in `docs/known-limitations.md`.
20. Make destructive operations explicit and reversible where possible.
21. Report failures honestly, with the exact command output summary.

---

## 21. Definition of done

A feature is done only when: the user workflow works end to end; the backend enforces authorization; input is validated; relevant tests (success and denial) pass; loading, empty, error, and permission-denied states exist; audit events are recorded; secrets are handled safely; docs are updated; no critical console, server, or test errors remain; it was tested in the intended environment; known limitations are documented.

A visually complete screen is not proof that the feature works.

---

## 22. Decisions log (replaces v1 "Open Questions")

Status key: **D** decided · **R** recommended, owner confirm · **O** open, needs research/owner.

| # | Question | Status | Answer |
|---|---|---|---|
| D1 | Build vs integrate | D | Build: control plane, SQL analyzer integration, Guardian, tool gateway, approvals, audit. Integrate: Postgres hosting, auth library, KMS, model providers, observability. |
| D2 | Managed Postgres vs self-provisioned | R | Managed via `DatabaseProvider`; Neon first. **Confirm Neon platform/reseller terms before public launch.** Keep `local-docker` and `external-postgres` drivers so no single provider is required. |
| D3 | Project DB isolation | D | One provider project per project; separate credentials per branch; no shared-schema multi-tenancy for customer data. |
| D4 | Data API approach | O | Spike PostgREST-style vs in-house at the start of Phase 2; ADR; not in MVP-0. |
| D5 | Project end-user auth | O | Decide before Phase 2: in-house on Better Auth primitives vs integrate a provider. |
| D6 | Function sandbox | O | MicroVM (Firecracker) vs gVisor vs V8 isolates; ADR before Phase 6. Never shared-kernel containers for untrusted tenants. |
| D7 | Model abstraction | D | `ModelGateway` interface, Vercel AI SDK adapter first, Zod-validated structured output, per-call budgets. |
| D8 | MCP authz | D | OAuth 2.1 resource-server model with audience-bound tokens (section 11.3); revalidate against the current spec at build time. |
| D9 | Lowest-cost prototype | R | Local Docker Postgres for development; Neon Free plan for first hosted tests; single container deploy for the control plane; measure before choosing paid tiers. |
| D10 | Branching implications | R | Schema-only branches by default; TTL cleanup; preview credentials never reach main; promote via migrations only. |
| D11 | BYOC control-plane residency | O | Document before Phase 7: what metadata, audit, and AI traces stay in the control plane. |
| D12 | AI trace contents and retention | R | Redacted args/results, no row data by default, 30-day retention for traces, longer for audit; user-deletable. |
| D13 | First 4–8 weeks | D | MVP-0 (section 17). |
| D14 | Hidden costs | R | AI tokens per task, provider compute for always-on branches, email provider, log storage, support load, abuse handling. Track in the Phase 0 cost sheet. |
| D15 | Legal and privacy | O | Before public launch: privacy policy, terms, data processing terms, subprocessor list, data deletion and export, breach process. Review GDPR, India's DPDP Act, CCPA applicability with counsel. SOC 2 after traction. |

| D16–D18 | Brand accent, code editor component, Storybook vs Ladle | O | Defaults and owner choices in `DESIGN.md` section 17. |
| D19–D21 | Latency/uptime targets, docs search, first-class agents | O | Defaults in `VIBE_CODER_DX.md` section 12. |

### 22.1 Missing requirements found in v1 (now in scope as noted)

- **Connect-existing-database onboarding** (MVP-0).
- **Transactional email provider** for verification, reset, invites (T02).
- **Terms, abuse handling, acceptable use** for hosted databases (D15).
- **Data deletion and export** for customers (Phase 5).
- **Region and data-residency selection** surfaced in onboarding (T06).
- **Postgres version-upgrade policy** (Phase 2 ADR).
- **Status page and support tooling** (before public launch).
- **Billing provider** (Stripe and/or a regional gateway such as Razorpay; decide before paid plans).
- **Dependency and secret scanning in CI** (T00).

---

## 23. Antigravity implementation plan

### 23.1 How Antigravity should work

- Read `AGENTS.md` (auto-loaded) and this file's sections 0, 8, 10, 20, 21 first.
- Antigravity loads workspace rules from `AGENTS.md`, `GEMINI.md`, or `.agents/rules/*.md`. A third-party guide reports a **12,000-character limit per rules file**, so keep `AGENTS.md` short and keep this long spec as a referenced document in `docs/PROJECT_SPEC.md`. [VERIFY limit in current Antigravity docs]
- Use `.agents/workflows/` for repeatable slash-command workflows if useful (for example `/verify` that runs lint, typecheck, and tests).

### 23.2 Standard prompt wrapper (paste before every task)

```text
You are implementing ONE task of PROJECT_NAME. The project name is a placeholder; do not invent a name.

Before changing anything:
1. Inspect the repository (structure, existing conventions, package scripts, tests).
2. Read AGENTS.md and docs/PROJECT_SPEC.md sections 0, 8, 10, 20, 21, and the task section below.
3. If the repository conflicts with the spec, stop and report the conflict.

Rules:
- Implement only this task. No unrelated refactoring. Preserve working code.
- Follow the architecture in the spec (modular monolith, DatabaseProvider, tool gateway, authz module).
- Enforce authorization server-side; never rely on the frontend or the model.
- Never expose, log, or hard-code secrets. Update .env.example for new variables.
- Add or update tests, including denial and failure paths.
- Run lint, typecheck, and tests. Fix failures.
- Do not fake functionality or leave non-working UI.
- Do not claim completion without having run the verification commands.

When finished, report: (a) files changed, (b) commands executed with pass/fail results, (c) acceptance criteria met or not met, (d) known limitations and follow-ups. Report failures honestly.

TASK: <paste the task block from section 23.5>
```

### 23.3 Task sizing rule

Each task is small enough to implement, review, and test on its own. If a task grows past one reviewable change, stop and split it.

### 23.4 First task to execute: **T00** (below)

### 23.5 Task list

#### T00 — Repository scaffold and quality gates
- **Objective:** Empty but production-shaped monorepo with CI, so every later task has a safe place to land.
- **Prerequisites:** none.
- **Scope:** pnpm workspace + Turborepo; `apps/web` (React/Vite), `apps/api` (Hono), `apps/worker`; `packages/{contracts,db,authz,audit,config}`; `infra/docker-compose.yml` (Postgres 18); `docs/{adr,security}`; `AGENTS.md`, `docs/PROJECT_SPEC.md`, `.env.example`; TypeScript strict; ESLint, Prettier; Vitest; Playwright stub; GitHub Actions CI (lint, typecheck, test, dependency audit, secret scan); health endpoint.
- **DB changes:** none (Compose Postgres only).
- **Security:** no secrets committed; secret-scanning step in CI; pinned dependency versions.
- **Also in T00 (DX0):** single error envelope with stable codes, `request_id`, and an error-code registry (`VIBE_CODER_DX.md` section 6).
- **Tests:** health endpoint test; error-envelope test for validation, auth, not-found, and server errors; CI passes on a clean clone.
- **Acceptance:** `pnpm install && pnpm lint && pnpm typecheck && pnpm test` pass; `docker compose up` gives a working local Postgres; README explains setup.
- **Manual verification:** clone fresh, follow README, confirm `/health` returns OK.

#### T01 — Control-plane schema and migration tooling
- **Objective:** Drizzle setup and first migrations for `users` bridge, `organizations`, `memberships`, `projects`, `environments`, `audit_events` skeleton.
- **Prerequisites:** T00.
- **Scope:** `packages/db`; migration scripts; seed script for local dev only.
- **Security:** UUID keys; tenant column on tenant-owned tables; app role without UPDATE/DELETE on `audit_events`; RLS on tenant tables as defense in depth.
- **Tests:** migration up from empty; constraint tests; app role cannot UPDATE/DELETE `audit_events`.
- **Acceptance:** migrations apply and are repeatable in CI via Testcontainers.

#### T02 — Platform authentication
- **Objective:** Email/password sign-up, verification, reset, sessions, sign-out behind `AuthService` (Better Auth).
- **Prerequisites:** T01.
- **Scope:** `apps/api` auth routes; email adapter (console in dev, provider in prod); session cookies (HttpOnly, Secure, SameSite); rate limiting and lockout.
- **Security:** argon2id/scrypt hashing via library; no secrets to browser; CSRF protection; verification and reset tokens expire and are single-use.
- **Tests:** success paths; wrong password; expired and reused tokens; brute-force limit; session invalidated on sign-out.
- **Acceptance:** all above pass; `AuthService` is the only import used by other modules.

#### T03 — Organizations, projects, RBAC, invitations
- **Objective:** Create and join organizations, create projects, enforce roles through one `authz.can` module.
- **Prerequisites:** T02.
- **Scope:** `packages/authz`, API routes, invitation flow with hashed single-use tokens.
- **Security:** no inline role checks in handlers; every route calls `authz.can`.
- **Tests:** role matrix (Owner/Admin/Developer/Viewer × actions); cross-org denial; removed member loses access immediately; invitation reuse and expiry.
- **Acceptance:** all spec 7.1 acceptance criteria pass as automated tests.

#### T04 — Audit service (hash-chained)
- **Objective:** Append-only audit events with `prev_hash`/`row_hash`, a verifier job, and wiring into T03 events.
- **Prerequisites:** T03.
- **Security:** no UPDATE/DELETE grants; redact sensitive fields; verify chain on schedule.
- **Tests:** chain verifies; tampering is detected; concurrent writes keep a consistent chain.
- **Acceptance:** membership and project events appear in the audit log; verifier flags a manually altered row in a test.

#### T04b — Design system foundation (blocks all UI tasks)
- **Objective:** Build `packages/ui` exactly as defined in `DESIGN.md`: tokens (light and dark), shadcn/ui primitives restyled through tokens, the product components in `DESIGN.md` section 4.2 that have no data dependency (`AppShell`, `PageHeader`, `AsyncBoundary`, `EmptyState`, `ErrorState`, `PermissionDenied`, `OfflineBanner`, `RiskBadge`, `StatusPill`, `CopyField`, `ConfirmDestructiveDialog`), Storybook with every state, and the automated UI gates in `DESIGN.md` section 12.
- **Prerequisites:** T00.
- **Security:** `CopyField` never renders secrets after creation; no secrets in stories.
- **Tests:** axe on every story in both themes; visual regression baseline; lint rules fail on hex, raw px, arbitrary Tailwind values, inline styles, and one-off components in `apps/web`; bundle-size baseline recorded.
- **Acceptance:** Storybook shows every component in all states, light and dark; all UI gates run in CI and pass; owner approves screenshots before T05 starts.
- **Manual verification:** keyboard-only walkthrough of every component; contrast spot checks.

#### T05 — Web shell and core screens
- **Objective:** Auth screens, organization and project dashboards, members, audit log view.
- **Prerequisites:** T02–T04, **T04b**, approved screen specs in `docs/screens/` for each screen (`DESIGN.md` section 14).
- **UI:** loading, empty, error, permission-denied, offline states on every screen; keyboard accessible; hide unimplemented modules.
- **Tests:** component tests; Playwright flow (sign up → create org → create project → view audit).
- **Acceptance:** no dead buttons; Viewer sees read-only UI and server also denies writes.

#### T06 — `DatabaseProvider` and project database provisioning
- **Objective:** Provider interface with `local-docker` and `neon` drivers; provisioning, branches, credentials; secret storage via envelope encryption.
- **Prerequisites:** T03.
- **Security:** connection strings stored encrypted; never logged or returned to browser; preview credentials cannot reach main; TTL for branches.
- **Tests:** driver contract tests run against both drivers; secret redaction tests; credential isolation test.
- **Acceptance:** create a project database, create and delete a preview branch, see region and limits in the UI. Verify provider terms and current API behavior. [VERIFY]

#### T07 — Schema inspection and table browser (read-only)
- **Objective:** Introspect schema via a restricted read-only role; browse tables.
- **Prerequisites:** T06.
- **Security:** introspection role has no write privileges; row browsing limited, paginated, audited.
- **Tests:** schema snapshot tests; write attempt through browser path fails.
- **Acceptance:** tables, columns, constraints, indexes, policies visible for a test DB.

#### T08 — SQL analyzer
- **Objective:** Parse and classify SQL with a real Postgres parser; destructive-change and extension-allowlist detection.
- **Prerequisites:** T00 (independent of DB).
- **Scope:** `packages/sql-analyzer`; versioned corpus (15.2).
- **Tests:** corpus of safe, risky, destructive, forbidden statements; fuzz for parser robustness.
- **Acceptance:** destructive-recall on the corpus is 100%; every misclassification found later is added to the corpus.

#### T09 — Migration pipeline with hash-bound approvals
- **Objective:** Create → validate → apply to preview → approval → (promotion in MVP-1) with history, using the state machine in 6.3.
- **Prerequisites:** T06, T07, T08.
- **DB changes:** `migrations`, `change_plans`, `approval_requests`.
- **Security:** approval bound to payload hash, environment, expiry; one-time consumption; Viewer cannot approve; audit on every transition.
- **Tests:** tampered payload rejected; expired approval rejected; double-use rejected; destructive migration requires stronger confirmation; failed migration marks Failed and reports real error.
- **Acceptance:** migration history visible; applying to preview works end to end.

#### T10 — Guardian v0 and connect-existing-database audit
- **Objective:** RLS inspector, lint rules (7.4), findings model, `external-postgres` read-only driver, audit report UI.
- **Prerequisites:** T07, T08.
- **Security:** read-only connection enforced at the role level, not just in code; SSRF protections on host input; connection string encrypted.
- **Tests:** a fixture database with known flaws yields the expected findings; no false "pass" on `USING (true)`; SSRF block tests.
- **Acceptance:** point it at a fixture Postgres and get correct, evidenced findings with remediation text.

#### T11 — Policy templates and simulator
- **Objective:** Ownership/tenant/role templates; generated test matrix (15.3); simulation UI.
- **Prerequisites:** T09, T10.
- **Tests:** allowed and denied paths per template; a deliberately broken policy fails the matrix.
- **Acceptance:** applying a template to a preview branch passes its matrix; a broken policy is flagged before approval.

#### T12 — Model gateway and structured planner
- **Objective:** `ModelGateway` interface, Zod-validated structured plans, risk classifier, budgets and timeouts. No tool execution yet.
- **Prerequisites:** T09.
- **Security:** model output never trusted; plans validated against schema; token and cost budgets enforced server-side.
- **Tests:** malformed model output rejected; budget exceeded stops the run; prompt-injection fixtures do not change risk class.
- **Acceptance:** a described app yields a validated plan with entities, schema proposal, and risk summary.

#### T13 — Tool gateway (read-only and draft tools)
- **Objective:** Typed tools executed as the calling user; traces with redaction; cancellation.
- **Prerequisites:** T12, T10.
- **Security:** authz on every call; row data unavailable by default; every call audited.
- **Tests:** a user cannot use tools beyond their role; injection via table content cannot trigger a forbidden tool; trace redaction tests.
- **Acceptance:** AI can inspect schema and draft a migration and policy for the caller's project only.

#### T14 — AI change workflow (vertical slice)
- **Objective:** Connect T12, T13, T09, T11: describe app → plan → draft migration and policies → lint and test → approval → apply to preview → verification → results.
- **Prerequisites:** T09–T13, T04b, approved screen spec for the AI Engineer screen.
- **UI:** AI Engineer screen with plan, tool timeline, validation results, approval controls.
- **Tests:** end-to-end Playwright for the student-marketplace scenario; failure at each stage reported truthfully; cancellation works.
- **Acceptance:** MVP-0 acceptance criteria (section 17) pass.

#### T15 — Project status, logs, and basic usage
- **Objective:** Project overview health, activity feed, basic logs, usage events for AI and provider data.
- **Prerequisites:** T06, T13.
- **Acceptance:** status and logs reflect real provider and platform state; usage labeled estimated vs billed.

#### T16 — Hardening pass
- **Objective:** Rate limits on sensitive endpoints, request size limits, security suite in CI, threat-model review, docs, known-limitations file.
- **Prerequisites:** T14.
- **Tests:** full security test list (15.1) runs in CI.
- **Acceptance:** all quality gates (section 24) green; threat-model table has no unmitigated critical item.

**Developer-experience tasks DX0–DX6** (error envelope, docs/marketing site, CLI `login`/`init`/`doctor`, agent setup and skill file, prompt library with CI-tested quickstart, client-key scanner, status page) are defined in `VIBE_CODER_DX.md` section 11. Schedule: DX0 inside T00/T03; DX1 after T04b; DX2 after T06; DX3 after DX2; DX4 after T14; DX5 and DX6 after T15.

**After T16:** MVP-1 tasks (promotion, Data API, end-user auth, usage dashboard, read-only MCP and CLI, storage) are written as the same task blocks once decisions D4 and D5 are made.

---

## 24. Quality gates (check at the end of every task)

- **Code quality:** lint clean; no dead code; no unrelated changes.
- **Type safety:** TypeScript strict passes; no `any` without justification.
- **Security:** no secrets in code, logs, or client bundles; input validated; authz tested including denial.
- **Tenant isolation:** cross-org and cross-project tests pass.
- **Migrations:** apply from empty; repeatable; reviewed SQL; rollback or restore noted.
- **API correctness:** matches OpenAPI; stable error codes; pagination present.
- **UI/UX:** all states handled; no dead controls; `DESIGN.md` section 12 gates (tokens-only lint, inventory-only components, axe in both themes, visual regression, state tests, Lighthouse budgets) pass; screenshots of all states attached to the task report; owner review done before the next UI task.
- **Accessibility:** keyboard navigable; contrast AA; labels and focus states.
- **Observability:** structured logs with request IDs; errors reported; key metrics emitted.
- **Deployment:** reproducible build; env vars documented; health check works.
- **Documentation:** README, ADRs, `.env.example`, known limitations updated.

---

## 25. Verification log (what was fact-checked)

Checked 2026-12-07 against current public sources. Items marked [VERIFY] elsewhere must be rechecked at build time.

| Claim | Result | Source |
|---|---|---|
| Antigravity loads rules from `AGENTS.md`, `GEMINI.md`, `.agents/rules/*.md`; supports workflows | Confirmed | antigravity.google/docs/rules |
| Antigravity rules/workflow files capped at 12,000 chars | **Unconfirmed**: third-party source only | thepromptshelf.dev Antigravity guide |
| MCP servers are OAuth 2.1 resource servers; RFC 9728 metadata required; RFC 8707 resource indicators required; audience validation required; current revision 2026-07-28 | Confirmed (re-check for newer revisions) | modelcontextprotocol.io/specification, workos.com MCP authorization article |
| PostgreSQL 19 released 2026-11-19; supported versions 15–19 | Confirmed | postgresql.org news |
| Neon is Databricks-owned; branching on all plans; Free plan 100 projects / 1 GB / 100 CU-hr; now offers backend primitives and an Agent Plan | Confirmed from vendor pages; **specific dollar rates are a third-party capture** | neon.com/pricing, neon.com/faqs, withorb.com pricing atlas |
| Supabase branching is Git-integrated and starts from an empty DB plus migrations/seed | Confirmed (secondary source) | bytebase.com comparison |
| Better Auth: MIT, absorbed Auth.js, Vercel acquisition announced 2026-07-07; Lucia deprecated | Confirmed from secondary sources; recheck license/roadmap | authjs.dev, guptadeepak.com, dev.to comparison |
| InsForge: Apache-2.0, agent-native Supabase alternative, CLI + skills, Deno functions, YC launch | Confirmed | github.com/InsForge, ycombinator.com launch page |
| Firecracker = microVM with dedicated kernel needing KVM; gVisor = user-space kernel without KVM | Confirmed (secondary articles) | dev.to sandbox comparisons |
| RLS lint rules and the `set_config('request.jwt.claims')` test pattern | From general Postgres security knowledge, **not sourced here**; validate in T10/T11 against Postgres docs | n/a |
| PostgreSQL 18 provides `uuidv7()` | From knowledge; verify at T01 | n/a |

---

## 26. Changes from v1

- Added market reality and a concrete wedge; moved Guardian and the safe migration pipeline to the front of the roadmap.
- Split platform auth from project end-user auth.
- Replaced the wide MVP with MVP-0 (vertical slice) and MVP-1.
- Replaced "ask Claude" sections (v1 section 22–23) with resolved decisions and an Antigravity-specific plan, prompt wrapper, and 17 sequenced tasks.
- Added hash-bound approvals, hash-chained audit log, real SQL parsing, row-data-off-by-default for AI tools, the RLS test matrix, the Guardian lint rules, and the connect-existing-database entry product.
- Pinned the stack with ADR summaries; pinned PostgreSQL 18 with a note on PostgreSQL 19.
- Moved MCP/CLI earlier as adapters over the tool gateway; moved BYOC and RAG later.
- Added the verification log and the missing-requirements list.
- Added `DESIGN.md` (anti-vibe-coded UI contract), `VIBE_CODER_DX.md` (agent-friendly onboarding, docs site, error envelope), and `ui.md`; added task T04b and tasks DX0–DX6.

**Build trust first. Add autonomy as the platform proves it can operate safely.**
