import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AppLanguage, ThemeMode } from '../../core/types/domain'

export type ActiveSectionId = 'sec0' | 'sec1' | 'sec2'

interface AppPreferencesState {
  theme: ThemeMode
  language: AppLanguage
  hapticsEnabled: boolean
  sfxEnabled: boolean
  activeSectionId: ActiveSectionId
  exploreMode: boolean
  setTheme: (theme: ThemeMode) => void
  toggleTheme: () => void
  setLanguage: (language: AppLanguage) => void
  setHapticsEnabled: (enabled: boolean) => void
  setSfxEnabled: (enabled: boolean) => void
  setActiveSectionId: (sectionId: ActiveSectionId) => void
  setExploreMode: (enabled: boolean) => void
}

export const useAppStore = create<AppPreferencesState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      language: 'en',
      hapticsEnabled: true,
      sfxEnabled: true,
      activeSectionId: 'sec1',
      exploreMode: false,
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set({ theme: get().theme === 'dark' ? 'light' : 'dark' }),
      setLanguage: (language) => set({ language }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setSfxEnabled: (sfxEnabled) => set({ sfxEnabled }),
      setActiveSectionId: (activeSectionId) => set({ activeSectionId }),
      setExploreMode: (exploreMode) => set({ exploreMode }),
    }),
    {
      name: 'svenskaduo-prefs',
    },
  ),
)
