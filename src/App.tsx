import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { useLiveQuery } from 'dexie-react-hooks'
import { MotionConfig } from 'framer-motion'
import { lazy, Suspense, useEffect, useMemo } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { sfxService } from './core/audio/sfxService'
import { db } from './data/db'
import { useFeedbackFlush } from './features/feedback/useFeedbackFlush'
import {
  DEFAULT_USER_STATS,
  seedCurriculumIfNeeded,
  STARTER_LEXEMES,
  STARTER_NODES,
  STARTER_UNITS,
} from './data/seed/seedData'
import { useAppStore } from './data/stores/useAppStore'
import { initCloudSyncLifecycle } from './data/sync/syncService'
import { LearnPage } from './features/learn/LearnPage'
import i18n from './i18n'
import { useAndroidBackButton } from './ui/hooks/useAndroidBackButton'
import { MobileShell, type MobileShellTab } from './ui/layout/MobileShell'

const LessonRunnerPage = lazy(() =>
  import('./features/lesson/LessonRunnerPage').then((m) => ({
    default: m.LessonRunnerPage,
  })),
)
const FlashcardsPage = lazy(() =>
  import('./features/review/FlashcardsPage').then((m) => ({
    default: m.FlashcardsPage,
  })),
)
const MinimalPairsPage = lazy(() =>
  import('./features/review/MinimalPairsPage').then((m) => ({
    default: m.MinimalPairsPage,
  })),
)
const EnEttSprintPage = lazy(() =>
  import('./features/review/EnEttSprintPage').then((m) => ({
    default: m.EnEttSprintPage,
  })),
)
const V2TrainerPage = lazy(() =>
  import('./features/review/V2TrainerPage').then((m) => ({
    default: m.V2TrainerPage,
  })),
)
const ReviewPage = lazy(() =>
  import('./features/review/ReviewPage').then((m) => ({
    default: m.ReviewPage,
  })),
)
const WordsPage = lazy(() =>
  import('./features/words/WordsPage').then((m) => ({
    default: m.WordsPage,
  })),
)
const ProfilePage = lazy(() =>
  import('./features/profile/ProfilePage').then((m) => ({
    default: m.ProfilePage,
  })),
)

function RouteFallback() {
  return (
    <div
      className="flex min-h-[40vh] w-full items-center justify-center px-4 py-12"
      role="status"
      aria-live="polite"
    >
      <div className="h-7 w-7 animate-spin rounded-full border-4 border-duo-green/30 border-t-duo-green" />
    </div>
  )
}

function useSyncDocumentTheme() {
  const theme = useAppStore((s) => s.theme)
  const sfxEnabled = useAppStore((s) => s.sfxEnabled)
  const language = useAppStore((s) => s.language)

  useEffect(() => {
    sfxService.setEnabled(sfxEnabled)
  }, [sfxEnabled])

  useEffect(() => {
    if (i18n.language !== language) {
      void i18n.changeLanguage(language)
    }
    document.documentElement.lang = language
  }, [language])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')

    const metaScheme = document.querySelector('meta[name="color-scheme"]')
    if (metaScheme) metaScheme.setAttribute('content', theme)

    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#131F24' : '#FFFFFF')
    }

    if (Capacitor.isNativePlatform()) {
      void StatusBar.setStyle({
        style: theme === 'dark' ? Style.Dark : Style.Light,
      })
      void StatusBar.setBackgroundColor({
        color: theme === 'dark' ? '#131F24' : '#FFFFFF',
      })
    }
  }, [theme])
}

function AppRoutes() {
  useAndroidBackButton()

  const units = useLiveQuery(
    () => db.units.orderBy('order').toArray(),
    [],
    STARTER_UNITS,
  )
  const lessonNodes = useLiveQuery(
    () => db.lessonNodes.toArray(),
    [],
    STARTER_NODES,
  )
  const lessonProgress = useLiveQuery(
    () => db.lessonProgress.toArray(),
    [],
    [],
  )
  const lexemes = useLiveQuery(
    () => db.lexemes.orderBy('frequencyRank').toArray(),
    [],
    STARTER_LEXEMES,
  )
  const cards = useLiveQuery(() => db.fsrsCards.toArray(), [], [])
  const stats = useLiveQuery(
    () => db.userStats.get('local-user'),
    [],
    DEFAULT_USER_STATS,
  )

  const activeStats = stats ?? DEFAULT_USER_STATS

  const shellTabs = useMemo<MobileShellTab[]>(
    () => [
      {
        path: '/',
        label: 'Learn',
        element: (
          <LearnPage
            units={units}
            nodes={lessonNodes}
            progress={lessonProgress}
            lexemes={lexemes}
          />
        ),
      },
      {
        path: '/review',
        label: 'Review',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ReviewPage
              cards={cards}
              totalLexemesCount={lexemes.length}
              dailyXp={activeStats.dailyXp}
              dailyGoalXp={activeStats.dailyGoalXp}
            />
          </Suspense>
        ),
      },
      {
        path: '/words',
        label: 'Words',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <WordsPage lexemes={lexemes} cards={cards} />
          </Suspense>
        ),
      },
      {
        path: '/profile',
        label: 'Profile',
        element: (
          <Suspense fallback={<RouteFallback />}>
            <ProfilePage stats={activeStats} />
          </Suspense>
        ),
      },
    ],
    [
      activeStats,
      cards,
      lessonNodes,
      lessonProgress,
      lexemes,
      units,
    ],
  )

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/lesson/:nodeId" element={<LessonRunnerPage mode="lesson" />} />
        <Route
          path="/review/weak-drill"
          element={<LessonRunnerPage mode="weak-drill" />}
        />
        <Route path="/review/flashcards" element={<FlashcardsPage />} />
        <Route path="/review/minimal-pairs" element={<MinimalPairsPage />} />
        <Route path="/review/en-ett-sprint" element={<EnEttSprintPage />} />
        <Route path="/review/v2-trainer" element={<V2TrainerPage />} />
        <Route path="/learn" element={<Navigate to="/" replace />} />
        <Route
          path="/"
          element={
            <MobileShell
              cefr={activeStats.currentCefr}
              streakDays={activeStats.streakDays}
              dailyXp={activeStats.dailyXp}
              dailyGoalXp={activeStats.dailyGoalXp}
              tabs={shellTabs}
            />
          }
        />
        <Route
          path="/review"
          element={
            <MobileShell
              cefr={activeStats.currentCefr}
              streakDays={activeStats.streakDays}
              dailyXp={activeStats.dailyXp}
              dailyGoalXp={activeStats.dailyGoalXp}
              tabs={shellTabs}
            />
          }
        />
        <Route
          path="/words"
          element={
            <MobileShell
              cefr={activeStats.currentCefr}
              streakDays={activeStats.streakDays}
              dailyXp={activeStats.dailyXp}
              dailyGoalXp={activeStats.dailyGoalXp}
              tabs={shellTabs}
            />
          }
        />
        <Route
          path="/profile"
          element={
            <MobileShell
              cefr={activeStats.currentCefr}
              streakDays={activeStats.streakDays}
              dailyXp={activeStats.dailyXp}
              dailyGoalXp={activeStats.dailyGoalXp}
              tabs={shellTabs}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  useSyncDocumentTheme()
  useFeedbackFlush()

  useEffect(() => {
    void seedCurriculumIfNeeded()
    return initCloudSyncLifecycle()
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </MotionConfig>
  )
}
