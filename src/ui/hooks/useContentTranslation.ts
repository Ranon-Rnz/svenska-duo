import { useCallback } from 'react'
import {
  resolveTranslation,
  type ResolvedTranslation,
  type Translatable,
} from '../../core/i18n/translation'
import { useAppStore } from '../../data/stores/useAppStore'

/** Resolves curriculum content for the current interface language. */
export function useContentTranslation(): (item: Translatable) => ResolvedTranslation {
  const language = useAppStore((s) => s.language)
  return useCallback((item: Translatable) => resolveTranslation(item, language), [language])
}
