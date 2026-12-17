import { ChevronDown, Search, Turtle, Volume2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../core/audio/audioService'
import { formatIntervalLabel, isCardDue } from '../../core/fsrs'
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

function buildInflectionEntries(
  lexeme: Lexeme,
  t: (key: string) => string,
): { label: string; value: string }[] {
  const inf = lexeme.inflections
  const rows: { label: string; value: string }[] = []
  if (inf.definite) rows.push({ label: t('words.details.definite'), value: inf.definite })
  if (inf.plural) rows.push({ label: t('words.details.plural'), value: inf.plural })
  if (inf.definitePlural)
    rows.push({ label: t('words.details.defPlural'), value: inf.definitePlural })
  if (inf.present) rows.push({ label: t('words.details.present'), value: inf.present })
  if (inf.past) rows.push({ label: t('words.details.past'), value: inf.past })
  if (inf.supine) rows.push({ label: t('words.details.supine'), value: inf.supine })
  if (inf.imperative)
    rows.push({ label: t('words.details.imperative'), value: inf.imperative })
  if (inf.neuter) rows.push({ label: t('words.details.neuter'), value: inf.neuter })
  if (inf.pluralAdj)
    rows.push({ label: t('words.details.pluralAdj'), value: inf.pluralAdj })
  return rows
}

export function WordsPage({ lexemes, cards }: WordsPageProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterOption>('all')
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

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

      if (
        item.sv.toLowerCase().includes(normalized) ||
        item.en.toLowerCase().includes(normalized)
      ) {
        return true
      }

      const infValues = Object.values(item.inflections)
      if (
        infValues.some(
          (val) => typeof val === 'string' && val.toLowerCase().includes(normalized),
        )
      ) {
        return true
      }

      return item.chunks.some(
        (chunk) =>
          chunk.sv.toLowerCase().includes(normalized) ||
          chunk.en.toLowerCase().includes(normalized),
      )
    })
  }, [lexemes, cardByLexemeId, filter, query])

  const handlePlay = async (
    key: string,
    textSv: string,
    audioFile: string,
    speed: 'normal' | 'slow',
  ) => {
    if (hapticsEnabled) void triggerLightHaptic()
    setPlayingKey(key)
    await audioService.playWord(textSv, audioFile, { speed })
    window.setTimeout(() => {
      setPlayingKey((prev) => (prev === key ? null : prev))
    }, 600)
  }

  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
          {t('words.title')}
        </h1>
        <p className="text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('words.subtitle', { count: lexemes.length })}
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
            const isExpanded = expandedId === item.id
            const inflections = isExpanded ? buildInflectionEntries(item, t) : []

            let dueText = t('words.details.unseen')
            if (card) {
              dueText = isCardDue(card)
                ? t('words.details.dueNow')
                : t('words.details.dueIn', {
                    label: formatIntervalLabel(card.due, new Date()),
                  })
            }

            return (
              <li key={item.id}>
                <DuoCard className="space-y-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handlePlay(item.id, item.sv, item.audioFile, 'normal')
                      }
                      aria-label={t('words.playWord', { word: item.sv })}
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                        playingKey === item.id
                          ? 'border-duo-blue-lip bg-duo-blue text-white'
                          : 'border-border-light bg-canvas-light text-duo-blue dark:border-border-dark dark:bg-canvas-dark',
                      )}
                    >
                      <Volume2 className="h-5 w-5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={
                        isExpanded
                          ? t('words.details.collapse', { word: item.sv })
                          : t('words.details.expand', { word: item.sv })
                      }
                      onClick={() => {
                        if (hapticsEnabled) void triggerLightHaptic()
                        setExpandedId((prev) => (prev === item.id ? null : item.id))
                      }}
                      className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            lang="sv"
                            className="truncate text-base font-extrabold text-[#3C3C3C] dark:text-white"
                          >
                            {item.sv}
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
                          {item.en}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <div className="text-right">
                          <span className="mb-1 block text-[10px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                            {t('words.strengthLabel')}
                          </span>
                          <MasteryBar
                            strengthPercent={strengthPercent}
                            bucket={bucket}
                            label={`${item.sv} ${t('words.strengthLabel')}`}
                          />
                        </div>
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 text-[#777777] transition-transform dark:text-[#AFAFAF]',
                            isExpanded && 'rotate-180',
                          )}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="space-y-3 border-t-2 border-border-light pt-3 dark:border-border-dark">
                      {/* Meta & Slow Audio Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                          <span className="rounded-lg bg-canvas-light px-2 py-1 dark:bg-canvas-dark">
                            {item.ipa}
                          </span>
                          <span className="rounded-lg bg-canvas-light px-2 py-1 dark:bg-canvas-dark">
                            {t('words.details.kellyRank', {
                              rank: item.frequencyRank,
                            })}
                          </span>
                          <span className="rounded-lg bg-canvas-light px-2 py-1 uppercase dark:bg-canvas-dark">
                            {item.partOfSpeech}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            void handlePlay(
                              `${item.id}-slow`,
                              item.sv,
                              item.audioFile,
                              'slow',
                            )
                          }
                          className={cn(
                            'flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-b-4 px-3 text-xs font-extrabold transition-transform active:translate-y-[2px]',
                            playingKey === `${item.id}-slow`
                              ? 'border-duo-purple-lip bg-duo-purple text-[#1F1726]'
                              : 'border-border-light bg-canvas-light text-duo-purple dark:border-border-dark dark:bg-canvas-dark',
                          )}
                        >
                          <Turtle className="h-4 w-4" aria-hidden="true" />
                          <span>{t('words.details.slowAudio')}</span>
                        </button>
                      </div>

                      {/* Inflections */}
                      {inflections.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                            {t('words.details.inflections')}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {inflections.map((row) => (
                              <span
                                key={row.label}
                                className="rounded-lg border border-border-light bg-canvas-light px-2.5 py-1 text-xs font-bold dark:border-border-dark dark:bg-canvas-dark"
                              >
                                <span className="text-[#777777] dark:text-[#AFAFAF]">
                                  {row.label}:{' '}
                                </span>
                                <span
                                  lang="sv"
                                  className="text-[#3C3C3C] dark:text-white"
                                >
                                  {row.value}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Example Chunks */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                          {t('words.details.chunks')}
                        </p>
                        <div className="space-y-2">
                          {item.chunks.map((chunk) => (
                            <div
                              key={chunk.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-border-light bg-canvas-light p-2.5 dark:border-border-dark dark:bg-canvas-dark"
                            >
                              <div className="min-w-0">
                                <p
                                  lang="sv"
                                  className="text-sm font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {chunk.sv}
                                </p>
                                <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                                  {chunk.en}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePlay(
                                    chunk.id,
                                    chunk.sv,
                                    chunk.audioFile,
                                    'normal',
                                  )
                                }
                                aria-label={t('words.playWord', { word: chunk.sv })}
                                className={cn(
                                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                                  playingKey === chunk.id
                                    ? 'border-duo-blue-lip bg-duo-blue text-white'
                                    : 'border-border-light bg-card-light text-duo-blue dark:border-border-dark dark:bg-card-dark',
                                )}
                              >
                                <Volume2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* FSRS Memory Stats */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                          {t('words.details.fsrsStats')}
                        </p>
                        <div className="flex flex-wrap gap-2 text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                          <span className="rounded-lg bg-canvas-light px-2.5 py-1 dark:bg-canvas-dark">
                            {dueText}
                          </span>
                          <span className="rounded-lg bg-canvas-light px-2.5 py-1 dark:bg-canvas-dark">
                            {t('words.details.reps', { count: card?.reps ?? 0 })}
                          </span>
                          <span className="rounded-lg bg-canvas-light px-2.5 py-1 dark:bg-canvas-dark">
                            {t('words.details.lapses', { count: card?.lapses ?? 0 })}
                          </span>
                          <span className="rounded-lg bg-canvas-light px-2.5 py-1 dark:bg-canvas-dark">
                            {t('words.details.strength', {
                              percent: strengthPercent,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </DuoCard>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
