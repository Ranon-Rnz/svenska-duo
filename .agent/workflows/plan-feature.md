---
description: Plan a new feature or phase safely against SvenskaDuo architecture and SPEC.md
---

# Plan Feature Workflow

1. Read `docs/SPEC.md` and `.agent/rules/project-rules.md` to confirm phase scope, non-goals, and architectural boundaries (`src/core`, `src/data`, `src/features`, `src/ui`, `src/i18n`).
2. Inspect existing interfaces in `src/core/types/domain.ts`, `src/data/db.ts`, and `src/data/sync/SyncAdapter.ts`.
3. List exact files to create or modify, including new translation keys in `src/i18n/en.json` and any Dexie schema version increments.
4. Identify edge cases (offline state, empty DB, Capacitor WebView vs desktop browser, Dark & Light mode contrast, `390x844` layout overflow).
5. Present the concise plan and wait for user confirmation before writing code.
