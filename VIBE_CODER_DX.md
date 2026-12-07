# VIBE_CODER_DX.md — Making PROJECT_NAME fast and reliable for vibe coders

> **Who this is for:** developers who build with AI coding agents (Cursor, Claude Code, Antigravity, Codex and similar) and want a backend that works the first time without becoming a security liability.
> **Core idea:** the agent is a user too. Everything a human sees must also be readable, scriptable, and predictable for an agent.
> **Companion files:** `docs/PROJECT_SPEC.md`, `DESIGN.md`, `AGENTS.md`.

---

## 1. Promises we can measure

Targets are goals to measure against, not marketing claims. Do not publish a number until it has been measured on production-like infrastructure.

| Metric | Target | How measured |
|---|---|---|
| Sign-up to first working backend (project + database ready) | ≤ 5 minutes | Activation funnel, synthetic test |
| Project ready to first successful authenticated API call | ≤ 2 minutes | Synthetic test, quickstart completion |
| Quickstart completion rate | Track from day one; set target after baseline | Docs analytics |
| Agent task success rate on the quickstart prompts (section 5) | Track from day one | Automated agent runs in CI against the real API |
| Error-then-successful-retry rate after an error with a hint | Track | API logs |
| API latency p95 | **[OPEN: D19]** set after first load test | Metrics |
| Uptime | Do not promise until measured | Status page |

---

## 2. Principles

1. **Copy-paste first.** The shortest path to a working app is a command or prompt you paste, not a tutorial you read.
2. **Agent-readable by default.** Machine-readable docs, structured errors, compact responses, JSON output on every CLI command.
3. **Safe by default.** RLS on, no service key in client code, previews before production. A vibe-coded app should not leak data because the agent forgot something.
4. **Deterministic.** Same input, same output. Stable error codes. No surprises.
5. **Small context cost.** Responses and docs are compact. Large MCP payloads and bloated docs waste an agent's context window.
6. **Honest.** Cold starts, limits, and quotas are documented and surfaced in the product. No hidden throttles.

---

## 3. The golden path

Illustrative commands. Final CLI name derives from the product name.

```bash
# 1. Install and log in (browser-based device login; token stored securely)
npx project-name login

# 2. Create a project and link the current folder
npx project-name init

# 3. Check everything is healthy (agents and humans both use this)
npx project-name doctor

# 4. Hand your agent the context it needs
npx project-name agent-setup   # writes AGENTS.md snippet + SKILL.md for the detected agent
```

`init` must: create the project, provision the database, write `.env.local` with **public** values only, add `.env.local` to `.gitignore` if missing, install the SDK, and print the next prompt to paste into the agent.

`doctor` must check: login state, project link, database reachable, RLS enabled on tables, no service-role key in client code, SDK version, and print fixes. Output: human text by default, `--json` for agents.

**Free-tier cold start:** scale-to-zero databases wake slowly on the first request. The CLI and dashboard must say so, and `doctor` must report it. Offer a keep-warm option on paid plans. (Neon's free tier suspends compute after 5 minutes idle; verify the current figure for whichever provider is used.)

---

## 4. Agent-facing surfaces (all required before public launch)

| Surface | Purpose | Notes |
|---|---|---|
| `/llms.txt` | Index of docs for LLMs (llms.txt convention) | Short, links to markdown docs |
| `/llms-full.txt` | Full docs in one markdown file | Generated at build time; keep under a documented size |
| Markdown mirror of every docs page (`/docs/<page>.md`) | Agents fetch clean markdown, not HTML | Same content as HTML page, generated from one source |
| `/skill.md` and repo `SKILL.md` | The canonical agent workflow: connect, create tables, add RLS, test | Mirrors the pattern other agent-native backends use |
| `/openapi.json` | Machine-readable API contract | Generated from Zod, versioned |
| MCP server | Tools for compatible agents | OAuth 2.1 resource server (spec 11.3); small, structured tool set |
| CLI with `--json` | Scriptable everywhere | Stable output schema, documented |
| `project-name agent-setup` | Installs the right context file for Cursor, Claude Code, Antigravity, Codex | Writes only to the project, shows a diff first |

Rules:
- Docs and `skill.md` are **tested**: a CI job runs an agent (or scripted equivalent) against the quickstart and fails if the quickstart breaks.
- No doc page may depend on JavaScript to be readable.
- Every code sample in docs is executed in CI where practical.

---

## 5. Prompt library (ships on the site and in `SKILL.md`)

Each prompt is copy-paste, tool-agnostic, and ends by asking the agent to **verify**. Prompts live in `docs/prompts/*.md` and are tested.

**Prompt 1 — Start a backend**
```text
Use PROJECT_NAME as the backend. Run `npx project-name doctor --json` and read the output.
Then read /llms.txt from the PROJECT_NAME docs. Create tables for: <describe your app>.
Enable row-level security on every table and restrict each user to their own rows.
Run `npx project-name guardian audit` and fix every Critical and High finding.
Report the exact commands you ran and their results.
```

**Prompt 2 — Add per-user data safely**
```text
Add a `<table>` table owned by the signed-in user. Use the PROJECT_NAME ownership policy template.
Generate the policy tests, run them, and show me which identities were allowed and which were denied.
Do not use the service key in any client code.
```

**Prompt 3 — Review before launch**
```text
Run `npx project-name guardian audit --json`. List every finding by severity with evidence.
Propose fixes as a migration. Apply it to a preview branch first, run the policy tests, and wait for my approval before promoting to main.
```

**Prompt 4 — Debug**
```text
Run `npx project-name logs --since 30m --json`. Find the cause of the failing request and show the log lines that prove it.
Propose the smallest fix. Do not change unrelated files.
```

---

## 6. Errors agents can act on

Every API and CLI error uses one envelope. This is part of the API foundation (T00/T03), not a later polish.

```json
{
  "error": {
    "code": "rls_policy_denied",
    "message": "The signed-in user cannot read rows owned by another user.",
    "hint": "Check the USING clause of policy `notes_select_own` on table `notes`.",
    "docs_url": "https://<docs-domain>/errors/rls_policy_denied.md",
    "request_id": "req_8f2c1a",
    "retryable": false
  }
}
```

Rules:
- `code` is stable and documented; never reuse or silently change a code.
- `hint` tells an agent the next concrete step. It must never include secrets or other tenants' data.
- `retryable` and `Retry-After` set correctly so agents do not hammer or give up early.
- Rate-limit and quota errors include limit, remaining, and reset time (headers and body).
- Every error code has a markdown page.

---

## 7. Safe defaults for vibe-coded apps

Vibe-coded apps fail in predictable ways. PROJECT_NAME should block or flag each:

| Common failure | Defense |
|---|---|
| Table created with RLS off | RLS on by default; Guardian flags RLS-off as Critical |
| `USING (true)` policy to "make it work" | Guardian Critical finding; migration pipeline flags it before apply |
| Service-role key pasted into frontend code | Keys are scoped; `doctor` and `project-name check-client` scan source and built bundles for service-key patterns **[P1]**; dashboard warns on first service-key use |
| Secrets committed to git | `init` gitignores env files; optional pre-commit hook installed by `agent-setup` |
| Agent runs destructive SQL on the live database | Preview-first, destructive classification, hash-bound approval |
| Public storage bucket by accident | Private by default; Guardian flags public buckets |
| No tests for access rules | Policy templates ship with generated tests |

---

## 8. Marketing and docs site

### 8.1 Stack and structure

- **Astro** static site, same tokens as the dashboard (`packages/ui`), content in markdown/MDX, deployed to a CDN. Minimal client JavaScript; interactive islands only where needed (copy buttons, prompt picker, search).
- Pages: Home, Quickstart, Docs, Guardian (RLS audit), Pricing (placeholder, no invented numbers), Changelog, Security, Status, Sign in / Get started.
- Docs search: client-side index (for example Pagefind), no third-party tracking scripts in the critical path.

### 8.2 Home page must show, above the fold

1. One-sentence value statement (what it is, who it is for).
2. A **copy-paste box** with the golden-path command and the agent prompt.
3. Primary action: Get started. Secondary: Read quickstart.
4. No stock imagery, no fake testimonials, no invented logos, no unmeasured speed claims.

### 8.3 Performance and reliability requirements

- Core Web Vitals "good" thresholds on mid-range mobile: **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1** (re-verify against current web.dev guidance). Lighthouse CI blocks regressions.
- Pages work without JavaScript for reading content.
- Self-hosted fonts, preloaded primary font, images with explicit dimensions, modern formats, no render-blocking third-party scripts.
- Status page showing real component status and incident history. Status data comes from real health checks, not manual toggles.
- Changelog with every user-visible change and every breaking change flagged.
- Honest documentation of limits, cold starts, quotas, and known issues.

### 8.4 SEO and discoverability for agents

`robots.txt` and sitemap; `llms.txt`; markdown mirrors; stable URLs (never break doc links; redirect on move); canonical tags; clear page titles. No cloaking: agents and humans see the same content.

---

## 9. SDK

- **TypeScript SDK** generated from OpenAPI, small, tree-shakeable, works in Node, edge, and browsers.
- Typed errors using the envelope in section 6. Retries with backoff on `retryable: true` only.
- Zero magic: explicit client creation, explicit auth, no global state, no auto-detected secrets.
- Browser build can only hold public keys. The SDK refuses to initialize with a service key in a browser environment and throws a clear error with a docs link.

---

## 10. Reliability behaviors vibe coders feel

- Idempotency keys on retryable writes; documented.
- Rate-limit headers on every response; documented limits per plan.
- Clear quota errors before surprise bills. Budget alerts as in spec 7.12.
- Health, latency, and error metrics exposed to the user per project in the dashboard.
- Status page and incident communication before public launch.
- Backups and tested restores (spec section 14). Promote nothing to Main without a preview run.

---

## 11. Tasks (add to the spec task list; run in parallel with backend tasks)

#### DX0 — Error envelope and request IDs (do inside T00/T03)
- **Objective:** Single error envelope (section 6) with stable codes, request IDs, and a code registry file; docs page per code generated from the registry.
- **Tests:** every route returns the envelope on validation, auth, authz, not-found, rate-limit, and server errors; no secrets in `hint`.
- **Acceptance:** error registry and generated docs pages exist; unit tests cover each error class.

#### DX1 — Docs and marketing site scaffold
- **Objective:** Astro site with tokens from `packages/ui`, quickstart skeleton, `llms.txt` and markdown mirror generation, Lighthouse CI.
- **Prerequisites:** T04b (design system foundation).
- **Tests:** build generates `/llms.txt`, `/llms-full.txt`, markdown mirrors; pages render with JavaScript disabled; Lighthouse budgets pass.
- **Acceptance:** site builds, passes budgets, and every page has a markdown twin.

#### DX2 — CLI: `login`, `init`, `doctor`, `--json`
- **Objective:** Golden path commands (section 3) with device-login, `.env.local` writing, gitignore handling, and `doctor` checks.
- **Prerequisites:** T03, T06.
- **Security:** tokens stored in the OS keychain where available; never print secrets; `init` writes public values only.
- **Tests:** snapshot tests for `--json` schemas; `doctor` detects a service key in client code in a fixture repo.
- **Acceptance:** a clean machine reaches a working project following only the quickstart.

#### DX3 — Agent setup and skill file
- **Objective:** `agent-setup` command and `SKILL.md` for Cursor, Claude Code, Antigravity, Codex; writes only to the project and shows a diff first.
- **Prerequisites:** DX2.
- **Acceptance:** generated files are small, accurate, and match the real CLI.

#### DX4 — Prompt library and quickstart tests
- **Objective:** Prompts in section 5 live in `docs/prompts/`; CI runs the quickstart against a real preview project and fails on breakage.
- **Prerequisites:** DX2, T14.
- **Acceptance:** CI job executes the quickstart end to end and reports pass/fail.

#### DX5 — Client-key scanner (P1)
- **Objective:** `project-name check-client` scans source and built bundles for service-key patterns and connection strings.
- **Tests:** fixtures with leaked keys are caught; clean fixtures pass; no false negatives on known key formats.

#### DX6 — Status page and latency dashboard
- **Objective:** Real health checks feed a public status page; per-project latency and error metrics in the dashboard.
- **Prerequisites:** T15.
- **Acceptance:** status reflects real check results; no manual toggles required.

---

## 12. Open decisions

| # | Decision | Default until decided |
|---|---|---|
| D19 | API latency and uptime targets | None published until measured |
| D20 | Docs search tool (Pagefind vs hosted) | Pagefind (static, no third-party scripts) |
| D21 | Which agents get first-class `agent-setup` support | Cursor, Claude Code, Antigravity, Codex |
