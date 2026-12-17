# SvenskaDuo — Living Specification

## 1. Product Vision
**SvenskaDuo** is a personal, offline-first, clean-room Android application (packaged via Capacitor) for learning **Swedish (Swedish -> English, targeting CEFR A1 to B1)**. It combines Duolingo's tactile, habit-forming progression loop with scientifically grounded linguistics and an Anki-grade FSRS spaced-repetition memory engine.

---

## 2. Core Linguistic & Pedagogical Pillars

1. **80/20 High-Frequency Swedish Core:**
   - Curriculum prioritized around the highest-utility Swedish vocabulary and structures (informed by *Kelly-listan* frequency rankings) so early lessons unlock real comprehension fast across A1 -> A2 -> B1.
2. **True FSRS Active Recall (`ts-fsrs`):**
   - Every lexeme and phrase chunk maintains an FSRS memory state in local IndexedDB (`SvenskaDuoDB`).
   - Dedicated **Anki-style Review Mode** with active recall and the four canonical FSRS ratings: **Again**, **Hard**, **Good**, and **Easy**.
   - **Hybrid Error-Driven Engine:** Mistakes in Duolingo-style lessons immediately lapse/penalize the item's FSRS card, populate an end-of-lesson Mistakes Review, and surface in **Weak Words Drill**.
3. **Phrase Chunking & Gender/Inflection Awareness:**
   - Vocabulary is taught in natural collocations and phrase chunks alongside explicit Swedish noun gender (`en` / `ett`) badges and inflection forms (definite, plural, verb tenses) rather than isolated dictionary lemmas.
4. **Swedish Minimal Pairs Trainer:**
   - Dedicated phonetic discrimination drills targeting high-confusion Swedish contrasts: long vs. short vowels (quantity/length) and `sj`-sound / `tj`-sound / `rs` retroflex contrasts, backed by **100% bundled offline neural MP3 audio** inside the APK.
5. **Forced Text Output & Active Production:**
   - Progression shifts from recognition (multiple choice, matching pairs, word-bank tile assembly) to **forced text output** (typing Swedish translations/inflections with accent-aware validation and immediate FSRS feedback).
6. **Phase 5 Retelling, Pronunciation & AI Dialogue:**
   - Guided story/audio retelling evaluation, Swedish speech recognition (e.g., Deepgram Swedish ASR) for pronunciation feedback, and contextual AI conversation practice built behind clean adapter boundaries.

---

## 3. Five-Phase Roadmap

| Phase | Scope | Status |
|---|---|---|
| **Phase 0** | Governance, spec, Vite + React + TS + Tailwind v4 + Capacitor 7 scaffold, clean-room 3D Duolingo UI shell (4 tabs), `ts-fsrs` & Dexie schema stubs, GitHub Actions Android APK build. | In Progress |
| **Phase 1** | Seeded A1 core curriculum (Kelly-listan aligned), full FSRS Flashcard Review (Anki mode), Words bank audio/filters, JSON Export/Import backup, daily XP & streak persistence. | Planned |
| **Phase 2** | Interactive Duolingo lesson engine (tile assembly, MCQ, listening, matching pairs, forced output), Hybrid Error-Driven FSRS lapse loop, Weak Words Drill, Guidebooks. | Planned |
| **Phase 3** | Bundled offline neural MP3 audio pipeline, Swedish Minimal Pairs trainer (vowel length & `sj`-sounds), A2 unit expansion & inflection drills. | Planned |
| **Phase 4** | B1 thematic units, Russian (`ru.json`) UI localization option, optional Supabase `SyncAdapter` cloud backup. | Planned |
| **Phase 5** | Retelling evaluation, Deepgram Swedish speech recognition & pronunciation scoring, AI dialogue scenarios. | Planned |

---

## 4. Architecture & Data Boundaries

- **`src/core/`**: Pure domain models (`domain.ts`), `fsrsEngine.ts` wrapping `ts-fsrs`, `exerciseEngine.ts`, `audioService.ts`, and `hapticsService.ts`.
- **`src/data/`**: `SvenskaDuoDB` (Dexie IndexedDB with `lexemes`, `fsrsCards`, `reviewLogs`, `lessonProgress`, `userStats`), `SyncAdapter.ts` (`LocalOnlySyncAdapter` now, `SupabaseSyncAdapter` later), `useAppStore.ts` (Zustand UI preferences), and `seedData.ts`.
- **`src/features/`**: `learn/`, `review/`, `words/`, `profile/`.
- **`src/ui/`**: Clean-room 3D design system (`DuoButton`, `DuoCard`, `ProgressBar`, `MasteryBar`, `TopBar`, `BottomNav`, `MobileShell`).
- **`src/i18n/`**: `i18next` with `en.json` now and zero refactoring needed for `ru.json`.

---

## 5. Explicit Non-Goals
- **No Hearts / Lives Punishment:** Learners are never locked out for making mistakes; errors drive FSRS scheduling instead.
- **No Ads or Paywalls:** 100% personal utility app.
- **No Leaderboards or Social Quests:** Gamification is strictly personal (streak, daily XP goal, activity heatmap, progress bars, haptics, sound effects).
