import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AppLanguage, ThemeMode } from '../../core/types/domain'

interface AppPreferencesState {
  theme: ThemeMode
  language: AppLanguage
  hapticsEnabled: boolean
  sfxEnabled: boolean
  setTheme: (theme: ThemeMode) => void
  toggleTheme: () => void
  setLanguage: (language: AppLanguage) => void
  setHapticsEnabled: (enabled: boolean) => void
  setSfxEnabled: (enabled: boolean) => void
}

export const useAppStore = create<AppPreferencesState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      language: 'en',
      hapticsEnabled: true,
      sfxEnabled: true,
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set({ theme: get().theme === 'dark' ? 'light' : 'dark' }),
      setLanguage: (language) => set({ language }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setSfxEnabled: (sfxEnabled) => set({ sfxEnabled }),
    }),
    {
      name: 'svenskaduo-prefs',
    },
  ),
)
