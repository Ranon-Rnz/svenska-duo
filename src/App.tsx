import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { useLiveQuery } from 'dexie-react-hooks'
import { MotionConfig } from 'framer-motion'
import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { sfxService } from './core/audio/sfxService'
import { db } from './data/db'
import i18n from './i18n'
import {
  DEFAULT_USER_STATS,
  seedCurriculumIfNeeded,
  STARTER_LEXEMES,
  STARTER_NODES,
  STARTER_UNITS,
} from './data/seed/seedData'
import { useAppStore } from './data/stores/useAppStore'
import { LearnPage } from './features/learn/LearnPage'
import { LessonRunnerPage } from './features/lesson/LessonRunnerPage'
import { ProfilePage } from './features/profile/ProfilePage'
import { FlashcardsPage } from './features/review/FlashcardsPage'
import { MinimalPairsPage } from './features/review/MinimalPairsPage'
import { ReviewPage } from './features/review/ReviewPage'
import { WordsPage } from './features/words/WordsPage'
import { useAndroidBackButton } from './ui/hooks/useAndroidBackButton'
import { MobileShell } from './ui/layout/MobileShell'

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

  return (
    <Routes>
      <Route path="/lesson/:nodeId" element={<LessonRunnerPage mode="lesson" />} />
      <Route
        path="/review/weak-drill"
        element={<LessonRunnerPage mode="weak-drill" />}
      />
      <Route path="/review/flashcards" element={<FlashcardsPage />} />
      <Route path="/review/minimal-pairs" element={<MinimalPairsPage />} />
      <Route
        path="*"
        element={
          <MobileShell
            cefr={activeStats.currentCefr}
            streakDays={activeStats.streakDays}
            dailyXp={activeStats.dailyXp}
            dailyGoalXp={activeStats.dailyGoalXp}
          >
            <Routes>
              <Route
                path="/"
                element={
                  <LearnPage
                    units={units}
                    nodes={lessonNodes}
                    progress={lessonProgress}
                    lexemes={lexemes}
                  />
                }
              />
              <Route
                path="/review"
                element={
                  <ReviewPage
                    cards={cards}
                    totalLexemesCount={lexemes.length}
                    dailyXp={activeStats.dailyXp}
                    dailyGoalXp={activeStats.dailyGoalXp}
                  />
                }
              />
              <Route
                path="/words"
                element={<WordsPage lexemes={lexemes} cards={cards} />}
              />
              <Route
                path="/profile"
                element={<ProfilePage stats={activeStats} />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </MobileShell>
        }
      />
    </Routes>
  )
}

export default function App() {
  useSyncDocumentTheme()

  useEffect(() => {
    void seedCurriculumIfNeeded()
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </MotionConfig>
  )
}
