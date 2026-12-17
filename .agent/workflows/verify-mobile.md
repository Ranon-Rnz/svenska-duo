---
description: Verify TypeScript, production bundle, and 390x844 mobile UI across Dark and Light modes
---

# Verify Mobile Workflow

1. Run TypeScript typecheck:
   ```bash
   npx tsc --noEmit
   ```
   Confirm exit code `0` and zero errors.

2. Run production Vite build:
   ```bash
   npm run build
   ```
   Confirm exit code `0` and clean `dist/` output.

3. Start the Vite dev server and open the app in Chrome DevTools at `390x844` mobile viewport.

4. Inspect every tab (`/#/`, `/#/review`, `/#/words`, `/#/profile`) and interactive modals in both **Dark Mode** and **Light Mode**:
   - Confirm zero console errors and zero uncaught page errors.
   - Confirm zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
   - Confirm sticky TopBar, BottomNav safe-area spacing, and `>= 44px` tap targets.
