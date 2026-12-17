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

## Verification Gate
- Never declare a task complete until both `npx tsc --noEmit` and `npm run build` pass with `0` errors.
- For UI changes, verify the running app at `390x844` in Chrome DevTools (Dark & Light mode) with zero console errors and zero horizontal overflow.
