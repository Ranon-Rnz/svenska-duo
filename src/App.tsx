import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { db } from './data/db'
import {
  ensureSeedData,
  PHASE_0_DUE_STUB_COUNT,
  SEED_CARDS,
  SEED_LEXEMES,
  SEED_USER_STATS,
  UNIT_1_PATH_NODES,
} from './data/seed/seedData'
import { useAppStore } from './data/stores/useAppStore'
import { LearnPage } from './features/learn/LearnPage'
import { ProfilePage } from './features/profile/ProfilePage'
import { ReviewPage } from './features/review/ReviewPage'
import { WordsPage } from './features/words/WordsPage'
import { MobileShell } from './ui/layout/MobileShell'

function useSyncDocumentTheme() {
  const theme = useAppStore((s) => s.theme)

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

export default function App() {
  useSyncDocumentTheme()

  useEffect(() => {
    void ensureSeedData()
  }, [])

  const lexemes = useLiveQuery(() => db.lexemes.toArray(), [], SEED_LEXEMES)
  const cards = useLiveQuery(() => db.fsrsCards.toArray(), [], SEED_CARDS)
  const stats = useLiveQuery(
    () => db.userStats.get('local-user'),
    [],
    SEED_USER_STATS,
  )

  const activeStats = stats ?? SEED_USER_STATS

  return (
    <HashRouter>
      <MobileShell
        cefr={activeStats.currentCefr}
        streakDays={activeStats.streakDays}
        dailyXp={activeStats.dailyXp}
        dailyGoalXp={activeStats.dailyGoalXp}
      >
        <Routes>
          <Route path="/" element={<LearnPage nodes={UNIT_1_PATH_NODES} />} />
          <Route
            path="/review"
            element={
              <ReviewPage cards={cards} dueCount={PHASE_0_DUE_STUB_COUNT} />
            }
          />
          <Route
            path="/words"
            element={<WordsPage lexemes={lexemes} cards={cards} />}
          />
          <Route path="/profile" element={<ProfilePage stats={activeStats} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MobileShell>
    </HashRouter>
  )
}
