import type { AppLanguage } from '../types/domain'

export interface Translatable {
  en: string
  ru?: string | null
}

export interface ResolvedTranslation {
  text: string
  /** Language the text is actually written in (Russian UI falls back to English). */
  lang: AppLanguage
}

/** Picks the text for the interface language; missing or blank Russian falls back to English. */
export function resolveTranslation(
  item: Translatable,
  language: AppLanguage,
): ResolvedTranslation {
  const ru = language === 'ru' ? item.ru?.trim() : ''
  return ru ? { text: ru, lang: 'ru' } : { text: item.en, lang: 'en' }
}

export function getTranslation(item: Translatable, language: AppLanguage): string {
  return resolveTranslation(item, language).text
}
