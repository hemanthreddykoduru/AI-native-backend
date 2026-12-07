# UI rules (place at `.agents/rules/ui.md`)

Authority: `DESIGN.md`. Read it before any UI work. Do not invent visual decisions.

## Before coding a screen
- Write the screen spec (`DESIGN.md` section 14) to `docs/screens/<screen>.md`. Stop and wait for owner approval.
- No screen work before the design system foundation task (T04b) is merged.

## While coding
- Use only components listed in `DESIGN.md` section 4, imported from `packages/ui`. Need a new one? Propose a row for the inventory first.
- Use semantic tokens only. No hex colors, raw px values, Tailwind arbitrary values (like `w-[137px]`), or inline `style` for visuals.
- One icon set (Lucide). No emoji icons. Fonts: Inter and JetBrains Mono only.
- Wrap every data view in `AsyncBoundary`. Implement all states: loading (skeleton), empty, error (retry + request ID), permission denied, offline, partial failure, destructive confirmation.
- Real data from the generated SDK types. No fake data, lorem ipsum, or buttons that do nothing. Hide unimplemented modules.
- Status and risk are never color-only: icon + label + color.
- Destructive actions use `ConfirmDestructiveDialog` (type the resource name). Show the real platform result; never show success early.
- Copy: sentence case; button = verb + object; errors = what happened, why, what to do, request ID. No hype, no emoji.
- Light and dark themes both must work.

## Banned
Decorative gradients, glass/blur, glow shadows, animated backgrounds, full-page spinners, layout shift, raw stack traces, secrets rendered after creation, autosave on security settings, `any` in props.

## Evidence required in every UI task report
Screenshots of all states (light and dark, desktop and 360px), axe results, Lighthouse numbers, keyboard-only walkthrough notes. Then stop for owner review before the next UI task.

## CI gates (must pass)
ESLint token and inventory rules, axe (light and dark), visual regression, per-screen state tests, Lighthouse budgets, TypeScript strict.
