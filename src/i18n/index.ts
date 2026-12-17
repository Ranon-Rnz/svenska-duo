import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './en.json'
import ru from './ru.json'

function getInitialLanguage(): 'en' | 'ru' {
  if (typeof window === 'undefined') return 'en'
  try {
    const raw = window.localStorage.getItem('svenskaduo-prefs')
    if (!raw) return 'en'
    const parsed = JSON.parse(raw) as { state?: { language?: string } }
    return parsed?.state?.language === 'ru' ? 'ru' : 'en'
  } catch {
    return 'en'
  }
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ru: { translation: ru },
  },
  lng: getInitialLanguage(),
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
})

export default i18n
