# SvenskaDuo Project Rules

## Mobile-First & Capacitor Standards
- Design baseline is `390x844` mobile portrait viewport with zero horizontal overflow (`scrollWidth <= innerWidth`).
- Respect Android system bars and notches using `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)`, and `env(safe-area-inset-right)`.
- All interactive tap targets MUST be at least `44px x 44px`.
- Apply `touch-action: manipulation` on interactive controls and prevent accidental text selection (`select-none`) on buttons, path nodes, and navigation chrome.
- Use `HashRouter` for routing so Capacitor WebView routes never 404 on reload or deep navigation.
- Always guard native Capacitor plugins (`Haptics`, `StatusBar`) with platform checks / try-catch web fallbacks.

## TypeScript & Code Quality
- Strict TypeScript is mandatory (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, zero `any`).
- Never hardcode user-facing copy inside React components; all strings belong in `src/i18n/en.json` (ready for `ru.json` and additional locales).
- Keep components clean-room and original; author custom SVGs (flags, icons, crests) cleanly without copying proprietary assets.

## Modular Boundaries
- `src/core/` — Domain types, FSRS engine wrapper (`ts-fsrs`), exercise engine, audio player service, haptics wrapper. Must not import React UI components.
- `src/data/` — Dexie IndexedDB schema (`SvenskaDuoDB`), seed/curriculum loaders, `SyncAdapter` interface, Zustand UI preference store.
- `src/features/` — Vertical feature slices: `learn/`, `review/`, `words/`, `profile/`.
- `src/ui/` — Shared Duolingo-inspired design system (`DuoButton`, `DuoCard`, `ProgressBar`, `MasteryBar`, `TopBar`, `BottomNav`, `MobileShell`).
- `src/i18n/` — Localization config (`i18next`) and translation JSON files.

## FSRS-7, Audio & Dexie Invariants
- **`ts-fsrs@6.0.1` (`FSRS-7`) State:** Initialize `DefaultScheduler({ version: 'FSRS-7', enableFuzz: true })` via an async singleton and always persist `stabilityFast`, `learningStep`, `weakScore`, and real `elapsedDays` on `fsrsCards`.
- **Dexie Transaction Safety:** Resolve `await getFsrsScheduler()` *before* opening `db.transaction('rw', ...)` so IndexedDB transactions never auto-commit (`TransactionInactiveError`).
- **Backward-Compatible Migrations & Seeding:** Increment `db.version(...)` with `.upgrade()` backfills; keep `seedCurriculumIfNeeded()` idempotent without overwriting user progress (migrate obsolete node IDs and recompute `streakDays` from `reviewLogs` on new days).
- **Offline Audio Paths & Slow Mode:** Resolve bundled MP3s via `${import.meta.env.BASE_URL}audio/sv/<file>` (Vite + Capacitor compatible) and set `preservesPitch = true` (`webkitPreservesPitch = true`) for `0.72x` slow playback.
- **Rapid-Tap Audio Safety:** Guard `catch`/cleanup logic with `this.activeAudio === audio` so an aborted older clip's `AbortError` never kills a newer clip.
- **i18n Hygiene:** Keep all user-facing copy and pluralized keys (`_one`/`_other`) in `src/i18n/en.json`—never hardcode UI strings in React components.

## Communication Language
- Always reply to the user in **Russian** in chat.
- Keep all source code, identifiers, filenames, tests, i18n keys, and git commit messages in English.

## Verification Gate
- Never declare a task complete until `npx tsc --noEmit`, `npm run build`, and `node --test tests/fsrsEngine.test.ts` pass with `0` errors.
- For UI changes, verify the running app at `390x844` (Dark & Light mode) with zero console errors and zero horizontal overflow via Chrome DevTools MCP or the Playwright fallback (`python tests/verify_mobile.py`, `python tests/test_runtime_integration.py`, using `taskkill /F /T` for Windows child-process cleanup).
