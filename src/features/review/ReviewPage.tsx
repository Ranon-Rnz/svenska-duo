import { Brain, Dumbbell, Layers, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FSRSCardRecord } from '../../core/types/domain'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'

export interface ReviewPageProps {
  cards: FSRSCardRecord[]
  dueCount: number
}

const RATING_PILLS = [
  { key: 'review.ratingAgain', color: 'border-duo-red-lip bg-duo-red text-white' },
  { key: 'review.ratingHard', color: 'border-duo-gold-lip bg-duo-gold text-[#1F2428]' },
  { key: 'review.ratingGood', color: 'border-duo-green-lip bg-duo-green text-white' },
  { key: 'review.ratingEasy', color: 'border-duo-blue-lip bg-duo-blue text-white' },
] as const

export function ReviewPage({ cards, dueCount }: ReviewPageProps) {
  const { t } = useTranslation()
  const [notice, setNotice] = useState<string | null>(null)

  const counts = cards.reduce(
    (acc, card) => {
      acc[card.bucket] += 1
      return acc
    },
    { new: 0, learning: 0, weak: 0, mastered: 0 },
  )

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
              {t('review.dueCount', { count: dueCount })}
            </p>
            <p className="mt-1 text-sm text-[#777777] dark:text-[#AFAFAF]">
              {t('review.dueSubtext')}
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
              onClick={() => setNotice(t('review.phaseNotice'))}
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              <span>{t('review.ankiCta')}</span>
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
              onClick={() => setNotice(t('review.phaseNotice'))}
            >
              <Dumbbell className="h-5 w-5" aria-hidden="true" />
              <span>{t('review.weakCta')}</span>
            </DuoButton>
            <p className="mt-1.5 text-center text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.weakHint')}
            </p>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-duo-blue/40 bg-duo-blue/10 px-3 py-2 text-xs font-bold text-duo-blue"
          >
            {notice}
          </div>
        )}
      </DuoCard>

      {/* 4-Button FSRS Scale Preview */}
      <DuoCard className="space-y-2.5">
        <h2 className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
          {t('review.ratingsTitle')}
        </h2>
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
      </DuoCard>

      {/* Compact Memory Stats Row */}
      <DuoCard className="space-y-2.5">
        <h2 className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
          {t('review.statsTitle')}
        </h2>
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <p className="text-lg font-extrabold tabular-nums text-duo-blue">
              {counts.new}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.statNew')}
            </p>
          </div>
          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <p className="text-lg font-extrabold tabular-nums text-duo-gold">
              {counts.learning}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.statLearning')}
            </p>
          </div>
          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <p className="text-lg font-extrabold tabular-nums text-duo-red">
              {counts.weak}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.statWeak')}
            </p>
          </div>
          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <p className="text-lg font-extrabold tabular-nums text-duo-green">
              {counts.mastered}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.statMastered')}
            </p>
          </div>
        </div>
      </DuoCard>
    </div>
  )
}
