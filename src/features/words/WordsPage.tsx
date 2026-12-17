import { Search, Volume2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../core/audio/audioService'
import { triggerLightHaptic } from '../../core/haptics/hapticsService'
import type {
  FSRSCardRecord,
  Lexeme,
  WordMasteryBucket,
} from '../../core/types/domain'
import { useAppStore } from '../../data/stores/useAppStore'
import { DuoCard } from '../../ui/components/DuoCard'
import { MasteryBar } from '../../ui/components/MasteryBar'
import { cn } from '../../ui/utils/cn'

export interface WordsPageProps {
  lexemes: Lexeme[]
  cards: FSRSCardRecord[]
}

type FilterOption = 'all' | 'learning' | 'weak' | 'mastered'

const FILTERS: { id: FilterOption; labelKey: string }[] = [
  { id: 'all', labelKey: 'words.filterAll' },
  { id: 'learning', labelKey: 'words.filterLearning' },
  { id: 'weak', labelKey: 'words.filterWeak' },
  { id: 'mastered', labelKey: 'words.filterMastered' },
]

export function WordsPage({ lexemes, cards }: WordsPageProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterOption>('all')
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [audioHint, setAudioHint] = useState<string | null>(null)

  const cardByLexemeId = useMemo(() => {
    const map = new Map<string, FSRSCardRecord>()
    for (const card of cards) {
      map.set(card.lexemeId, card)
    }
    return map
  }, [cards])

  const filteredLexemes = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return lexemes.filter((item) => {
      const card = cardByLexemeId.get(item.id)
      const bucket: WordMasteryBucket = card?.bucket ?? 'new'

      if (filter !== 'all' && bucket !== filter) {
        return false
      }
      if (!normalized) return true
      return (
        item.swedish.toLowerCase().includes(normalized) ||
        item.english.toLowerCase().includes(normalized)
      )
    })
  }, [lexemes, cardByLexemeId, filter, query])

  const handlePlay = async (item: Lexeme) => {
    if (hapticsEnabled) void triggerLightHaptic()
    setPlayingId(item.id)
    setAudioHint(t('words.playStubToast'))
    await audioService.playWord(item.swedish, item.audioAsset)
    window.setTimeout(() => setPlayingId(null), 500)
  }

  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
          {t('words.title')}
        </h1>
        <p className="text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('words.subtitle')}
        </p>
      </header>

      {/* Search Bar */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#777777] dark:text-[#AFAFAF]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('words.searchPlaceholder')}
          aria-label={t('words.searchPlaceholder')}
          className="min-h-[46px] w-full rounded-2xl border-2 border-border-light bg-card-light pr-4 pl-10 text-sm font-semibold text-[#3C3C3C] placeholder:text-[#8E8E8E] focus:border-duo-blue focus:outline-none dark:border-border-dark dark:bg-card-dark dark:text-white dark:placeholder:text-[#7E9099]"
        />
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => {
          const active = filter === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (hapticsEnabled) void triggerLightHaptic()
                setFilter(item.id)
              }}
              className={cn(
                'min-h-[44px] rounded-xl border-2 px-3.5 text-xs font-extrabold tracking-wide uppercase select-none transition-colors',
                active
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                  : 'border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]',
              )}
            >
              {t(item.labelKey)}
            </button>
          )
        })}
      </div>

      {audioHint && (
        <div
          role="status"
          className="rounded-xl border border-duo-blue/30 bg-duo-blue/10 px-3 py-2 text-xs font-semibold text-duo-blue"
        >
          {audioHint}
        </div>
      )}

      {/* Lexeme List */}
      {filteredLexemes.length === 0 ? (
        <DuoCard className="py-8 text-center text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
          {t('words.emptyState')}
        </DuoCard>
      ) : (
        <ul className="space-y-3">
          {filteredLexemes.map((item) => {
            const card = cardByLexemeId.get(item.id)
            const strengthPercent = card?.strengthPercent ?? 0
            const bucket = card?.bucket ?? 'new'

            return (
              <li key={item.id}>
                <DuoCard className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handlePlay(item)}
                      aria-label={`Play ${item.swedish}`}
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                        playingId === item.id
                          ? 'border-duo-blue-lip bg-duo-blue text-white'
                          : 'border-border-light bg-canvas-light text-duo-blue dark:border-border-dark dark:bg-canvas-dark',
                      )}
                    >
                      <Volume2 className="h-5 w-5" aria-hidden="true" />
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-base font-extrabold text-[#3C3C3C] dark:text-white">
                          {item.swedish}
                        </span>
                        {item.gender && (
                          <span
                            className={cn(
                              'rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase',
                              item.gender === 'en'
                                ? 'bg-duo-blue/15 text-duo-blue'
                                : 'bg-duo-purple/20 text-duo-purple',
                            )}
                          >
                            {item.gender}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                        {item.english}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <span className="mb-1 block text-[10px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                      {t('words.strengthLabel')}
                    </span>
                    <MasteryBar
                      strengthPercent={strengthPercent}
                      bucket={bucket}
                      label={`${item.swedish} ${t('words.strengthLabel')}`}
                    />
                  </div>
                </DuoCard>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
