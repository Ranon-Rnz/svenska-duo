import {
  ArrowLeftRight,
  BarChart3,
  Brain,
  CheckCircle2,
  ChevronDown,
  Dumbbell,
  Ear,
  Layers,
  Sparkles,
  Target,
  Timer,
} from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  EN_ETT_STATS_META_KEY,
  parseEnEttStats,
} from '../../core/enEtt/enEttService'
import {
  buildSevenDayForecast,
  evaluateDailyQuests,
  getDailyQuestMetaKey,
  isCardDue,
  parseDailyQuestActivity,
  toLocalDateKey,
} from '../../core/fsrs'
import { summarizeMinimalPairStats } from '../../core/minimalPairs/minimalPairsEngine'
import {
  MINIMAL_PAIR_STATS_META_KEY,
  parseMinimalPairStats,
} from '../../core/minimalPairs/minimalPairsService'
import { parseV2Stats, V2_DRILLS, V2_STATS_META_KEY } from '../../core/v2/v2Service'
import type { FSRSCardRecord } from '../../core/types/domain'
import { MERGED_LEXEMES } from '../../data/curriculum/curriculumRegistry'
import { db } from '../../data/db'
import { STARTER_MINIMAL_PAIRS } from '../../data/seed/seedData'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { ProgressBar } from '../../ui/components/ProgressBar'
import { cn } from '../../ui/utils/cn'

const NOUN_COUNT = MERGED_LEXEMES.filter((lex) => lex.gender).length

export interface ReviewPageProps {
  cards: FSRSCardRecord[]
  totalLexemesCount: number
  dailyXp?: number
  dailyGoalXp?: number
}

const RATING_PILLS = [
  { key: 'review.ratingAgain', color: 'border-duo-red-lip bg-duo-red text-white' },
  { key: 'review.ratingHard', color: 'border-duo-gold-lip bg-duo-gold text-[#1F2428]' },
  { key: 'review.ratingGood', color: 'border-duo-green-lip bg-duo-green text-white' },
  { key: 'review.ratingEasy', color: 'border-duo-blue-lip bg-duo-blue text-white' },
] as const

export function ReviewPage({
  cards,
  totalLexemesCount,
  dailyXp = 0,
  dailyGoalXp = 50,
}: ReviewPageProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const todayKey = toLocalDateKey()
  const [statsOpen, setStatsOpen] = useState(false)

  const minimalPairsCount = useLiveQuery(
    () => db.minimalPairs.count(),
    [],
    STARTER_MINIMAL_PAIRS.length,
  )
  const minimalPairMeta = useLiveQuery(
    () => db.metadata.get(MINIMAL_PAIR_STATS_META_KEY),
    [],
    undefined,
  )
  const enEttMeta = useLiveQuery(
    () => db.metadata.get(EN_ETT_STATS_META_KEY),
    [],
    undefined,
  )
  const v2Meta = useLiveQuery(
    () => db.metadata.get(V2_STATS_META_KEY),
    [],
    undefined,
  )
  const questMeta = useLiveQuery(
    () => db.metadata.get(getDailyQuestMetaKey(todayKey)),
    [todayKey],
    undefined,
  )

  const minimalPairSummary = useMemo(
    () => summarizeMinimalPairStats(parseMinimalPairStats(minimalPairMeta?.value)),
    [minimalPairMeta?.value],
  )
  const enEttStats = useMemo(
    () => parseEnEttStats(enEttMeta?.value),
    [enEttMeta?.value],
  )
  const v2Stats = useMemo(() => parseV2Stats(v2Meta?.value), [v2Meta?.value])

  const questActivity = useMemo(
    () => parseDailyQuestActivity(questMeta?.value, todayKey),
    [questMeta?.value, todayKey],
  )

  const quests = useMemo(
    () => evaluateDailyQuests(questActivity, dailyXp, dailyGoalXp),
    [dailyGoalXp, dailyXp, questActivity],
  )
  const questsDoneCount = quests.filter((q) => q.completed).length

  const forecast = useMemo(() => buildSevenDayForecast(cards, new Date()), [cards])
  const maxForecastCount = useMemo(
    () => Math.max(1, ...forecast.map((d) => d.dueCount)),
    [forecast],
  )
  const totalForecastCount = useMemo(
    () => forecast.reduce((sum, d) => sum + d.dueCount, 0),
    [forecast],
  )

  const weekdayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language === 'ru' ? 'ru-RU' : 'en-US', {
        weekday: 'short',
      }),
    [i18n.language],
  )

  const stats = useMemo(() => {
    const now = new Date()
    let dueCount = 0
    let newCardsCount = 0
    let learningCount = 0
    let weakCount = 0
    let masteredCount = 0

    for (const card of cards) {
      if (isCardDue(card, now)) {
        dueCount += 1
      }
      if (card.bucket === 'new') newCardsCount += 1
      else if (card.bucket === 'learning') learningCount += 1
      else if (card.bucket === 'weak') weakCount += 1
      else if (card.bucket === 'mastered') masteredCount += 1
    }

    const unseededNew = Math.max(0, totalLexemesCount - cards.length)
    return {
      dueCount,
      newCount: newCardsCount + unseededNew,
      learningCount,
      weakCount,
      masteredCount,
    }
  }, [cards, totalLexemesCount])

  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
          {t('review.title')}
        </h1>
        <p className="text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('review.subtitle')}
        </p>
      </header>

      {/* Due Counter Hero Card */}
      <DuoCard elevated className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-duo-blue/15 px-3 py-1 text-xs font-extrabold text-duo-blue">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>FSRS-7</span>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
              {t('review.dueCount', { count: stats.dueCount })}
            </p>
            <p className="mt-1 text-sm text-[#777777] dark:text-[#AFAFAF]">
              {stats.dueCount > 0 ? t('review.dueSubtext') : t('review.allCaughtUp')}
            </p>
          </div>
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-duo-green/15 text-duo-green">
            <Brain className="h-8 w-8" aria-hidden="true" />
          </div>
        </div>

        {/* Primary & Secondary CTAs */}
        <div className="space-y-3 pt-1">
          <div>
            <DuoButton
              variant="green"
              size="lg"
              fullWidth
              onClick={() =>
                navigate(
                  stats.dueCount > 0
                    ? '/review/flashcards'
                    : '/review/flashcards?mode=ahead',
                )
              }
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              <span>
                {stats.dueCount > 0
                  ? t('review.ankiCta')
                  : t('review.ankiAheadCta')}
              </span>
            </DuoButton>
            <p className="mt-1.5 text-center text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.ankiHint')}
            </p>
          </div>

          <div>
            <DuoButton
              variant="blue"
              size="lg"
              fullWidth
              onClick={() => navigate('/review/weak-drill')}
            >
              <Dumbbell className="h-5 w-5" aria-hidden="true" />
              <span>{t('review.weakCta')}</span>
              <span className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-xs font-extrabold">
                {t('review.weakCountBadge', { count: stats.weakCount })}
              </span>
            </DuoButton>
            <p className="mt-1.5 text-center text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.weakHint')}
            </p>
          </div>
        </div>
      </DuoCard>

      {/* Compact 2x2 Trainer Grid */}
      <div className="grid grid-cols-2 gap-3">
        {/* Flashcards (FSRS / Anki) */}
        <DuoCard
          elevated
          className="flex flex-col justify-between gap-3 border-duo-green/40 bg-duo-green/10 p-3.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-duo-green/20 text-duo-green">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-duo-green/15 px-2 py-0.5 text-[10px] font-extrabold text-duo-green">
                FSRS
              </span>
            </div>
            <h2 className="text-sm font-extrabold leading-tight text-[#3C3C3C] dark:text-white">
              {t('review.flashcardsCard.title')}
            </h2>
            <p className="text-[11px] font-bold text-duo-green">
              {stats.dueCount > 0
                ? t('review.flashcardsCard.statsDue', { count: stats.dueCount })
                : t('review.flashcardsCard.statsNew', { count: totalLexemesCount })}
            </p>
          </div>
          <DuoButton
            variant="green"
            size="sm"
            fullWidth
            onClick={() =>
              navigate(
                stats.dueCount > 0
                  ? '/review/flashcards'
                  : '/review/flashcards?mode=ahead',
              )
            }
            className="min-w-0 px-2 text-xs"
          >
            <span className="truncate leading-tight">
              {t('review.flashcardsCard.cta')}
            </span>
          </DuoButton>
        </DuoCard>

        {/* Minimal Pairs Ear Trainer */}
        <DuoCard
          elevated
          className="flex flex-col justify-between gap-3 border-duo-purple/50 bg-duo-purple/10 p-3.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-duo-purple/25 text-duo-purple">
                <Ear className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-duo-purple/15 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-duo-purple">
                {minimalPairsCount}
              </span>
            </div>
            <h2 className="text-sm font-extrabold leading-tight text-[#3C3C3C] dark:text-white">
              {t('review.minimalPairsCard.title')}
            </h2>
            <p className="text-[11px] font-bold text-duo-purple">
              {minimalPairSummary.accuracyPercent !== null
                ? t('review.minimalPairsCard.statsTrained', {
                    total: minimalPairsCount,
                    accuracy: minimalPairSummary.accuracyPercent,
                  })
                : t('review.minimalPairsCard.statsNew', {
                    total: minimalPairsCount,
                  })}
            </p>
          </div>
          <DuoButton
            variant="purple"
            size="sm"
            fullWidth
            onClick={() => navigate('/review/minimal-pairs')}
            className="min-w-0 px-2 text-xs"
          >
            <span className="truncate leading-tight">
              {t('review.minimalPairsCard.cta')}
            </span>
          </DuoButton>
        </DuoCard>

        {/* En / Ett Gender Sprint */}
        <DuoCard
          elevated
          className="flex flex-col justify-between gap-3 border-duo-blue/40 bg-duo-blue/10 p-3.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-duo-blue/20 text-duo-blue">
                <Timer className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-duo-blue/15 px-2 py-0.5 text-[10px] font-extrabold text-duo-blue">
                60s
              </span>
            </div>
            <h2 className="text-sm font-extrabold leading-tight text-[#3C3C3C] dark:text-white">
              {t('review.enEttCard.title')}
            </h2>
            <p className="text-[11px] font-bold text-duo-blue">
              {enEttStats.totalRounds > 0
                ? t('review.enEttCard.statsTrained', {
                    best: enEttStats.bestScore,
                    accuracy: enEttStats.bestAccuracy,
                  })
                : t('review.enEttCard.statsNew', { count: NOUN_COUNT })}
            </p>
          </div>
          <DuoButton
            variant="blue"
            size="sm"
            fullWidth
            onClick={() => navigate('/review/en-ett-sprint')}
            className="min-w-0 px-2 text-xs"
          >
            <span className="truncate leading-tight">
              {t('review.enEttCard.cta')}
            </span>
          </DuoButton>
        </DuoCard>

        {/* V2 Word-Order Trainer */}
        <DuoCard
          elevated
          className="flex flex-col justify-between gap-3 border-duo-gold/50 bg-duo-gold/10 p-3.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-duo-gold/25 text-[#9A6E00] dark:text-duo-gold">
                <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-duo-gold/20 px-2 py-0.5 text-[10px] font-extrabold text-[#9A6E00] dark:text-duo-gold">
                V2 / BIFF
              </span>
            </div>
            <h2 className="text-sm font-extrabold leading-tight text-[#3C3C3C] dark:text-white">
              {t('review.v2Card.title')}
            </h2>
            <p className="text-[11px] font-bold text-[#9A6E00] dark:text-duo-gold">
              {v2Stats.totalRounds > 0
                ? t('review.v2Card.statsTrained', {
                    accuracy: v2Stats.bestAccuracy,
                  })
                : t('review.v2Card.statsNew', { count: V2_DRILLS.length })}
            </p>
          </div>
          <DuoButton
            variant="gold"
            size="sm"
            fullWidth
            onClick={() => navigate('/review/v2-trainer')}
            className="min-w-0 px-2 text-xs"
          >
            <span className="truncate leading-tight">
              {t('review.v2Card.cta')}
            </span>
          </DuoButton>
        </DuoCard>
      </div>

      {/* Daily Solo Quests */}
      <DuoCard className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-duo-gold" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
              {t('review.quests.title')}
            </h2>
          </div>
          <span className="rounded-full bg-duo-gold/15 px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-[#9A6E00] dark:text-duo-gold">
            {t('review.quests.completedCount', { done: questsDoneCount })}
          </span>
        </div>

        <div className="space-y-2.5">
          {quests.map((q) => {
            const titleKey =
              q.id === 'xp_goal'
                ? 'review.quests.xpGoalTitle'
                : q.id === 'lesson_or_cards'
                  ? 'review.quests.lessonOrCardsTitle'
                  : 'review.quests.pairsOrReviewTitle'
            return (
              <div
                key={q.id}
                className={cn(
                  'space-y-1.5 rounded-xl border p-2.5',
                  q.completed
                    ? 'border-duo-green/50 bg-duo-green/10'
                    : 'border-border-light bg-canvas-light dark:border-border-dark dark:bg-canvas-dark',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold text-[#3C3C3C] dark:text-white">
                    <CheckCircle2
                      className={cn(
                        'h-4 w-4 shrink-0',
                        q.completed
                          ? 'text-duo-green'
                          : 'text-[#B8B8B8] dark:text-[#556770]',
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t(titleKey)}</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-extrabold tabular-nums text-[#777777] dark:text-[#AFAFAF]">
                    {q.completed
                      ? t('review.quests.doneTag')
                      : `${q.current}/${q.target}`}
                  </span>
                </div>
                <ProgressBar
                  value={q.current}
                  max={q.target}
                  tone={q.completed ? 'green' : 'gold'}
                  heightClass="h-2"
                  label={t(titleKey)}
                />
              </div>
            )
          })}
        </div>
      </DuoCard>

      {/* Default-Collapsed Memory Statistics Accordion */}
      <DuoCard className="p-0">
        <button
          type="button"
          aria-expanded={statsOpen}
          onClick={() => setStatsOpen((open) => !open)}
          className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left select-none"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-duo-blue/15 text-duo-blue">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                {t('review.statsAccordion.title')}
              </p>
              <p className="truncate text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                {t('review.statsAccordion.summary', {
                  mastered: stats.masteredCount,
                  due7d: totalForecastCount,
                })}
              </p>
            </div>
          </div>
          <ChevronDown
            className={cn(
              'h-5 w-5 shrink-0 text-[#777777] transition-transform dark:text-[#AFAFAF]',
              statsOpen && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>

        {statsOpen && (
          <div className="space-y-4 border-t border-border-light px-4 py-4 dark:border-border-dark">
            {/* 7-Day FSRS Forecast */}
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                    {t('review.forecast.title')}
                  </h2>
                  <p className="mt-0.5 text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.statsAccordion.forecastHint')}
                  </p>
                </div>
                <span className="shrink-0 rounded-lg bg-duo-blue/15 px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-duo-blue">
                  {t('review.forecast.totalUpcoming', { count: totalForecastCount })}
                </span>
              </div>

              <div
                className="grid grid-cols-7 items-end gap-1.5 pt-1"
                role="img"
                aria-label={t('review.forecast.title')}
              >
                {forecast.map((day) => {
                  const barHeightPct =
                    day.dueCount === 0
                      ? 8
                      : Math.max(16, Math.round((day.dueCount / maxForecastCount) * 100))
                  const parsedDate = new Date(`${day.dateKey}T12:00:00`)
                  const dayLabel =
                    day.offsetDays === 0
                      ? t('review.forecast.todayLabel')
                      : weekdayFormatter.format(parsedDate)
                  return (
                    <div
                      key={day.dateKey}
                      className="flex flex-col items-center gap-1"
                    >
                      <span className="text-[10px] font-extrabold tabular-nums text-[#777777] dark:text-[#AFAFAF]">
                        {day.dueCount}
                      </span>
                      <div className="flex h-20 w-full items-end rounded-lg bg-canvas-light p-1 dark:bg-canvas-dark">
                        <div
                          className={cn(
                            'w-full rounded-md transition-all duration-300',
                            day.dueCount === 0
                              ? 'bg-border-light dark:bg-border-dark'
                              : day.offsetDays === 0
                                ? 'bg-duo-green'
                                : 'bg-duo-blue',
                          )}
                          style={{ height: `${barHeightPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-extrabold uppercase text-[#777777] dark:text-[#AFAFAF]">
                        {dayLabel}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Memory Distribution */}
            <div className="space-y-2 border-t border-border-light pt-3 dark:border-border-dark">
              <div>
                <h2 className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                  {t('review.statsTitle')}
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {t('review.statsAccordion.distributionHint')}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
                  <p className="text-lg font-extrabold tabular-nums text-duo-blue">
                    {stats.newCount}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.statNew')}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
                  <p className="text-lg font-extrabold tabular-nums text-duo-gold">
                    {stats.learningCount}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.statLearning')}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
                  <p className="text-lg font-extrabold tabular-nums text-duo-red">
                    {stats.weakCount}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.statWeak')}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
                  <p className="text-lg font-extrabold tabular-nums text-duo-green">
                    {stats.masteredCount}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.statMastered')}
                  </p>
                </div>
              </div>
            </div>

            {/* 4-Button FSRS Scale Preview */}
            <div className="space-y-2 border-t border-border-light pt-3 dark:border-border-dark">
              <div>
                <h2 className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                  {t('review.ratingsTitle')}
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {t('review.statsAccordion.ratingsHint')}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {RATING_PILLS.map((pill) => (
                  <div
                    key={pill.key}
                    className={`flex min-h-[44px] items-center justify-center rounded-xl border-b-4 px-2 text-xs font-extrabold uppercase ${pill.color}`}
                  >
                    {t(pill.key)}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </DuoCard>
    </div>
  )
}
