# Screen Spec: Core Web Shell (T05)

- **Screens:** Landing, Auth (Sign in / Sign up), Organizations & Projects, Members, Audit Log.
- **States:** Every data view is wrapped in `AsyncBoundary` supporting `loading`, `empty`, `error` (with retry + `request_id`), `permission-denied`, `offline`, `partial-failure`, and `success`.
- **RBAC:** Viewer sees read-only UI; all mutations are enforced server-side via `authz.can`.
- **Components:** Uses only `@repo/ui` (`AppShell`, `PageHeader`, `AsyncBoundary`, `StatusPill`, `RiskBadge`, `CopyField`).
