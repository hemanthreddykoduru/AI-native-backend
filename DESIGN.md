# DESIGN.md — PROJECT_NAME Design System and UI Contract

> **Authority:** This file is the single source of truth for UI. Antigravity must not invent colors, spacing, components, or copy styles that are not defined here. If something is missing, propose an addition to this file first, get owner approval, then build.
> **Goal:** a dashboard that feels designed, not generated. Consistent, dense, technical, trustworthy.
> **Placeholder:** product name is `PROJECT_NAME`. Brand accent color is an owner decision (see 3.1, **[OPEN: D16]**).

---

## 1. Principles

1. **Clarity over decoration.** Information hierarchy first. No decorative gradients, glassmorphism, or animation for its own sake.
2. **Dense but readable.** Developer-oriented layouts. Tables, diffs, and code are first-class.
3. **Safe by design.** Risk is always visible. Destructive actions look and behave differently from safe ones.
4. **Honest UI.** No fake data, no buttons that do nothing, no features shown that do not exist.
5. **One way to do each thing.** One button component, one table component, one dialog pattern, one empty-state pattern.
6. **Accessible by default.** WCAG 2.2 AA is the floor, not a stretch goal.

---

## 2. Stack constraints

- React + TypeScript (strict), Vite, TanStack Router and Query, Tailwind CSS.
- **shadcn/ui primitives (Radix under the hood)** are the only base component source. Copy them into `packages/ui` and restyle through tokens only.
- Icons: **one icon set** (Lucide). No emoji as icons, no mixed icon sets.
- Fonts: **Inter** (UI) and **JetBrains Mono** (code, SQL, hashes), self-hosted, with system-font fallbacks. No other typefaces.
- Component work lives in `packages/ui`. `apps/web` composes components; it does not define new visual primitives.
- Component documentation and visual testing: Storybook (or Ladle) for every component in `packages/ui`.

---

## 3. Design tokens

Tokens are CSS variables defined once in `packages/ui/src/tokens.css`, mapped into the Tailwind theme. Components use semantic tokens only. **No hex codes, no raw pixel values, and no Tailwind arbitrary values (for example `w-[137px]`, `text-[#333]`) inside components.** ESLint enforces this (section 12).

### 3.1 Color

Light and dark themes are both required from day one. Dark mode is not an afterthought.

```css
:root {
  /* Neutral scale (slate-like, cool) */
  --bg:            #ffffff;
  --bg-subtle:     #f8fafc;
  --bg-muted:      #f1f5f9;
  --border:        #e2e8f0;
  --border-strong: #cbd5e1;
  --text:          #0f172a;
  --text-muted:    #475569;
  --text-subtle:   #64748b;

  /* Accent — placeholder until owner picks brand color (D16) */
  --accent:        #4f46e5;
  --accent-hover:  #4338ca;
  --accent-fg:     #ffffff;

  /* Semantic */
  --success:       #15803d;  --success-bg: #f0fdf4;
  --warning:       #b45309;  --warning-bg: #fffbeb;
  --danger:        #b91c1c;  --danger-bg:  #fef2f2;
  --info:          #1d4ed8;  --info-bg:    #eff6ff;

  /* Risk classes (match spec section 7.10) */
  --risk-read:     var(--text-subtle);
  --risk-low:      var(--info);
  --risk-medium:   var(--warning);
  --risk-high:     var(--danger);
  --risk-critical: #7f1d1d;

  --focus-ring:    var(--accent);
}

:root[data-theme="dark"] {
  --bg:            #0b1020;
  --bg-subtle:     #111729;
  --bg-muted:      #1a2238;
  --border:        #263049;
  --border-strong: #3a4766;
  --text:          #e6eaf5;
  --text-muted:    #a8b3cf;
  --text-subtle:   #8793b2;
  --accent:        #818cf8;
  --accent-hover:  #a5b4fc;
  --accent-fg:     #0b1020;
  --success:       #4ade80;  --success-bg: #0f2a1a;
  --warning:       #fbbf24;  --warning-bg: #2a1f0a;
  --danger:        #f87171;  --danger-bg:  #2d1214;
  --info:          #60a5fa;  --info-bg:    #101f3a;
}
```

Rules:
- Text on any background must meet **4.5:1** contrast (3:1 for large text and UI borders). Verify both themes in CI (section 12).
- **Color is never the only signal.** Every status and risk badge also has an icon and a text label.
- Respect `prefers-color-scheme` by default; allow manual override stored per user.
- Final accent and exact neutral values are subject to owner review. Changing a token must never require editing components.

### 3.2 Typography

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| `text-xs` | 12 / 16 | 400–500 | Meta, badges |
| `text-sm` | 14 / 20 | 400–500 | **Default UI text**, table cells |
| `text-base` | 16 / 24 | 400 | Long-form, docs |
| `text-lg` | 18 / 28 | 600 | Section headings |
| `text-xl` | 20 / 28 | 600 | Page subtitles |
| `text-2xl` | 24 / 32 | 600 | Page titles |
| `mono-sm` | 13 / 20 | 400 | SQL, code, hashes, IDs |

Sentence case everywhere. No ALL CAPS except tiny labels (`text-xs`, tracking-wide, used sparingly).

### 3.3 Spacing, radius, elevation, motion

- **Spacing:** 4px base. Allowed steps: 1, 2, 3, 4, 6, 8, 12, 16 (Tailwind scale). Nothing outside the scale.
- **Radius:** `sm` 4px (inputs, badges), `md` 6px (buttons, cards), `lg` 8px (dialogs). Nothing else.
- **Elevation:** borders first, shadows only on overlays (dialogs, popovers, menus). One shadow token (`shadow-overlay`).
- **Motion:** 100–150ms ease-out for state changes only. No entrance animations, no parallax, no looping animation except loading indicators. Honor `prefers-reduced-motion`.
- **Breakpoints:** 640, 768, 1024, 1280. Dashboard is optimized for 1024+ and must remain fully usable down to 360px for view and approve flows.

---

## 4. Component inventory

**Rule:** if a component is not in this table, it does not exist. To add one: add a row here (props, states, a11y), add a Storybook story with every state, add tests, get owner approval. No one-off components inside `apps/web`.

### 4.1 Base primitives (shadcn/ui, restyled through tokens)

Button (primary, secondary, ghost, destructive; sizes sm/md), IconButton (requires `aria-label`), Input, Textarea, Select, Combobox, Checkbox, Switch, RadioGroup, Label, FormField (label + control + hint + error), Dialog, AlertDialog, Sheet, DropdownMenu, Popover, Tooltip, Tabs, Table (primitive), Badge, Alert, Toast, Skeleton, Separator, Command (palette), Breadcrumb, Pagination.

All primitives: keyboard operable, visible focus ring (`--focus-ring`, 2px, 2px offset), disabled and loading states (loading buttons keep width and set `aria-busy`).

### 4.2 Product components

| Component | Purpose | Required states / notes |
|---|---|---|
| `AppShell` | Sidebar + top bar + content; org/project switcher | Collapsible sidebar; unimplemented modules hidden or marked "Coming soon", never clickable-and-empty |
| `PageHeader` | Title, description, primary action, breadcrumbs | One primary action max |
| `AsyncBoundary` | Wraps every data view; renders the six states in section 6 | Mandatory for all fetched data |
| `DataTable` | Sortable, paginated (cursor), filterable tables | Loading skeleton rows, empty, error, row actions menu, keyboard row nav, sticky header |
| `CodeBlock` / `SqlViewer` | Read-only code with copy button | Mono font, line numbers optional, horizontal scroll, never truncates silently |
| `DiffViewer` | Schema, SQL, and policy diffs | Added/removed with +/- icons plus color (not color alone) |
| `RiskBadge` | Read-only / Low / Medium / High / Critical | Icon + label + color token |
| `StatusPill` | Change state (Draft … RolledBack), env status | Matches state machine in spec 6.3 exactly |
| `FindingCard` | Guardian finding | Severity, resource, explanation, evidence (collapsible), remediation, "safe to automate" flag, verification status |
| `PolicyExplainer` | Plain-language policy explanation beside SQL | Always shows both |
| `PlanStepper` | AI change plan steps with live status | Per-step: pending, running, succeeded, failed, skipped |
| `ToolTimeline` | AI tool calls, args (redacted), results, duration | Expandable; shows real status only |
| `ApprovalPanel` | Shows what will change, environment, risk, hash, undo path; Approve / Reject | Approve disabled until diff and validation results are viewed; shows short payload hash |
| `ConfirmDestructiveDialog` | Destructive confirmation | Requires typing the resource name; destructive button style; states the undo path or says "cannot be undone" |
| `EnvironmentSwitcher` | Main vs preview branches | Main is visually marked; writes to Main show a persistent banner |
| `EmptyState` | Explains what the area is, why it is empty, one clear next action | Required on every list |
| `ErrorState` | What happened, what to do, retry, request ID (copyable) | Never a raw stack trace |
| `PermissionDenied` | Names the missing permission and who can grant it | Never a blank page |
| `OfflineBanner` | Connection lost / reconnecting | Non-blocking |
| `CopyField` | Value with copy button (IDs, keys prefixes) | Secret values: shown once at creation, then masked forever |
| `UsageMeter` | Usage vs limit; labels estimated vs billed | Shows unit and period |

---

## 5. Layout patterns

- **App shell:** left sidebar (240px, collapsible to icons), top bar (org/project switcher, environment switcher, command palette, user menu), content max-width 1280px except tables and diffs (full width).
- **List page:** `PageHeader` → filters → `DataTable` → pagination.
- **Detail page:** `PageHeader` with `StatusPill` → tabs → content.
- **AI Engineer screen:** three regions: conversation (left), plan and tool timeline (center), validation and approval (right). On narrow screens the regions become tabs.
- **Settings:** left sub-nav plus form sections, each section saved explicitly (no silent autosave for security settings).
- **Density:** default row height 40px, compact 32px option for tables. Padding from the spacing scale only.

---

## 6. State contract (mandatory)

Every screen and every data-backed component implements **all** of these via `AsyncBoundary`:

| State | Requirement |
|---|---|
| Loading | Skeleton matching final layout (no spinners for full pages; no layout shift) |
| Empty | `EmptyState` with a real next action |
| Success | Normal view |
| Error | `ErrorState` with retry and copyable request ID |
| Permission denied | `PermissionDenied` with what is missing |
| Offline / disconnected | `OfflineBanner`; keep last known data visible and marked stale |
| Partial failure | Show what loaded; mark failed sections with inline `ErrorState` |
| Destructive confirmation | `ConfirmDestructiveDialog` |

A PR (task) that adds a screen without all states is **not done**.

---

## 7. Content and copy

- **Voice:** direct, calm, technical. No hype, no exclamation marks, no emoji in the product UI.
- **Sentence case** for headings, buttons, and menu items.
- **Buttons:** verb + object ("Create project", "Apply to preview"). Never "Submit" or "OK".
- **Error format:** (1) what happened, (2) why if known, (3) what to do, (4) request ID. Example: "Migration failed on the preview branch. Column `notes.owner_id` already exists. Edit the migration and run it again. Request ID: req_8f2c…"
- **Terminology (use exactly):** Organization, Project, Environment, Main, Preview branch, Migration, Policy, Finding, Change plan, Approval, Audit log. Do not mix synonyms.
- **No placeholder copy** (lorem ipsum, "Coming soon" text inside live features, fake names, fake metrics). Use real or clearly labeled sample data in Storybook only.
- Numbers: show units and period. Money: label "estimated" or "billed".

---

## 8. Risk and destructive-action UX

- Risk classes from the spec map to `RiskBadge` everywhere they appear.
- **High and Critical** changes: show full diff, impacted environment, and undo path inside `ApprovalPanel`; Approve button is enabled only after the diff region is scrolled or expanded.
- **Destructive** actions: `ConfirmDestructiveDialog` with typed resource name. Destructive buttons never sit next to the primary action without spacing and a distinct style.
- **Main environment:** persistent colored banner and distinct `EnvironmentSwitcher` state whenever the user is acting on Main.
- Approvals display the short payload hash (first 8 chars, monospace, copyable) so users can see what they are approving.
- After an action: show the real result from the platform. Never show success before the platform confirms.

---

## 9. Accessibility (WCAG 2.2 AA floor)

- Every interactive element reachable and operable by keyboard; logical tab order; no keyboard traps; Escape closes overlays and returns focus.
- Visible focus indicator on all focusable elements.
- Semantic HTML first (`button`, `a`, `table`, headings in order). ARIA only to fill gaps.
- Form fields have visible labels; errors are announced (`aria-live` / `aria-describedby`).
- Icon-only buttons have accessible names. Images have alt text or are marked decorative.
- Target size at least 24x24 CSS px (prefer 32+).
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Tables: proper headers; sortable columns announce sort state.
- Test with axe in CI and manually with keyboard-only and a screen reader before MVP-0 release.

---

## 10. UI performance budgets

- Core Web Vitals "good" thresholds for the dashboard and marketing site: **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1** (measured on a mid-range mobile profile in Lighthouse CI; re-verify thresholds against current web.dev guidance).
- Initial dashboard JS budget: set at T04b from the first measured baseline and **enforced in CI** (fail build on regression above 10%). Route-level code splitting required; heavy components (diff viewer, code editor) are lazy-loaded.
- No layout shift: skeletons match final layout; reserve image and font space; self-hosted fonts with `font-display: swap` and preload for the primary font.
- Tables over 100 rows are paginated or virtualized.

---

## 11. Banned patterns

Antigravity must not produce any of the following. Reviewers reject them on sight.

- Hard-coded colors, spacing, font sizes, or Tailwind arbitrary values in components
- New components not listed in section 4
- Fake or hard-coded data in shipped screens; lorem ipsum; stock names like "John Doe"
- Buttons, menu items, or links that do nothing; routes that render empty shells
- Emoji as icons or decoration; mixed icon sets
- Decorative gradients, blur/glass effects, glow shadows, animated backgrounds
- Spinners for full-page loads (use skeletons); layout shift on load
- Raw errors, stack traces, or "Something went wrong" with no next step
- Color-only status indication
- `any` in UI props; untyped API responses (use generated SDK types)
- Inline `style` attributes for visual styling
- Copy that over-promises ("instant", "unbreakable", "100% secure")
- Secrets, connection strings, or full API keys rendered in the UI after creation
- Autosave on security-sensitive settings

---

## 12. Automated UI gates (set up in task T04b, enforced in CI)

| Gate | Tool | Fails the build when |
|---|---|---|
| No raw values / arbitrary Tailwind | ESLint (`no-arbitrary-value` style rule), custom lint for hex and `style=` | Any hex, `px` literal, arbitrary class, or inline style in components |
| Components in inventory only | Custom lint: `apps/web` may only import visual components from `packages/ui` | One-off component defined in `apps/web` |
| Accessibility | `axe-core` via Playwright on every screen and every Storybook state, light and dark | Any serious or critical violation |
| Contrast | axe contrast rule in both themes | Below AA |
| Visual regression | Playwright screenshots (or Storybook visual tests), light and dark, desktop and 360px | Unreviewed pixel diff above threshold |
| States present | Playwright test per screen: loading, empty, error, forbidden | Missing state |
| Performance | Lighthouse CI (budgets in section 10) | Budget regression |
| Types | TypeScript strict, generated API types | Type error |

---

## 13. Process: how UI tasks run (anti vibe-coding)

1. **Design before code.** For each screen, Antigravity first writes a **screen spec** (template in section 14) in `docs/screens/<screen>.md` and stops for owner approval.
2. **Tokens and components first.** No screen work until T04b (design system foundation) is done and merged.
3. **Build from inventory.** Compose existing components. If one is missing, propose it (section 4 rule).
4. **Real data only.** Screens are wired to the real API or to a typed mock server that mirrors the OpenAPI contract and is clearly marked as such in tests only.
5. **Evidence in the report.** Every UI task report includes screenshots of all states (light and dark), the axe result, and the Lighthouse numbers.
6. **Owner review gate.** The owner reviews the screenshots and keyboard flow before the next UI task starts.
7. **No drive-by styling.** A task that changes visual output outside its screen spec is rejected.

---

## 14. Screen spec template

```markdown
# Screen: <name>
- Route:
- Purpose (one sentence):
- Who can see it (roles) and who can act:
- Data (API endpoints and fields used):
- Layout (pattern from section 5, regions):
- Components used (from section 4 only):
- Primary action / secondary actions:
- States: loading / empty / error / forbidden / offline / partial (what each shows):
- Destructive actions and confirmations:
- Copy (headings, buttons, empty-state text, error text):
- Keyboard flow:
- Responsive behavior (1024+, 768, 360):
- Test plan (Playwright cases, axe, screenshots):
- Open questions:
```

---

## 15. MVP-0 screen list (each needs a screen spec before coding)

1. Sign up, sign in, verify email, reset password
2. Organization home: projects list, members, invite
3. Project overview: environment status, recent activity, quick actions, AI entry point
4. Database: tables list, table detail (columns, constraints, indexes, policies)
5. Migrations: history, detail with `DiffViewer`, `StatusPill`
6. Security: findings list and `FindingCard` detail, audit report for connected database
7. Policy simulator: identity picker, operation matrix results (allowed and denied shown separately)
8. AI Engineer: conversation, `PlanStepper`, `ToolTimeline`, `ApprovalPanel`
9. Settings: project, environments, API keys (shown once), secret references, members, audit log

Anything not on this list is not built in MVP-0.

---

## 16. Marketing site

Separate static site (Astro) sharing the same tokens from `packages/ui`. Details and performance requirements are in `VIBE_CODER_DX.md` section 8.

---

## 17. Open decisions

| # | Decision | Default until decided |
|---|---|---|
| D16 | Brand accent color and wordmark | Placeholder accent in 3.1; no logo |
| D17 | Code editor component for the SQL editor (CodeMirror 6 vs Monaco) | CodeMirror 6 (smaller bundle); confirm at the SQL editor task |
| D18 | Storybook vs Ladle | Storybook, unless bundle or CI time is a problem |
