import { Brain, Dumbbell, Layers, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { isCardDue } from '../../core/fsrs'
import type { FSRSCardRecord } from '../../core/types/domain'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'

export interface ReviewPageProps {
  cards: FSRSCardRecord[]
  totalLexemesCount: number
}

const RATING_PILLS = [
  { key: 'review.ratingAgain', color: 'border-duo-red-lip bg-duo-red text-white' },
  { key: 'review.ratingHard', color: 'border-duo-gold-lip bg-duo-gold text-[#1F2428]' },
  { key: 'review.ratingGood', color: 'border-duo-green-lip bg-duo-green text-white' },
  { key: 'review.ratingEasy', color: 'border-duo-blue-lip bg-duo-blue text-white' },
] as const

export function ReviewPage({ cards, totalLexemesCount }: ReviewPageProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [weakModalOpen, setWeakModalOpen] = useState(false)
  const weakDialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)

  useEffect(() => {
    const dialog = weakDialogRef.current
    if (!dialog) return
    if (weakModalOpen && !dialog.open) {
      dialog.showModal()
    } else if (!weakModalOpen && dialog.open) {
      dialog.close()
    }
  }, [weakModalOpen])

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

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = weakDialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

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
              onClick={() => setWeakModalOpen(true)}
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
      </DuoCard>

      {/* Weak Words Drill Preview Modal */}
      <dialog
        ref={weakDialogRef}
        aria-labelledby="weak-modal-title"
        closedby="any"
        onClose={() => setWeakModalOpen(false)}
        onPointerDown={(e) => {
          pressedOutsideRef.current = isPointerOutside(e)
        }}
        onPointerUp={(e) => {
          if (pressedOutsideRef.current && isPointerOutside(e)) {
            setWeakModalOpen(false)
          }
          pressedOutsideRef.current = false
        }}
        className="m-auto w-[calc(100%-24px)] max-w-md rounded-3xl border-2 border-border-light bg-canvas-light p-5 text-[#3C3C3C] shadow-2xl dark:border-border-dark dark:bg-canvas-dark dark:text-white"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-duo-red/15 text-duo-red">
              <Dumbbell className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1
                id="weak-modal-title"
                className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
              >
                {t('review.weakModal.title')}
              </h1>
              <p className="text-xs font-bold text-duo-blue">
                {t('review.weakModal.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWeakModalOpen(false)}
            aria-label={t('review.weakModal.close')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mb-3 text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
          {t('review.weakModal.description')}
        </p>

        <DuoCard className="mb-5">
          <p className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
            {stats.weakCount > 0
              ? t('review.weakModal.weakCountLine', { count: stats.weakCount })
              : t('review.weakModal.emptyWeak')}
          </p>
        </DuoCard>

        <div className="space-y-2.5">
          <DuoButton
            variant="blue"
            fullWidth
            disabled={stats.weakCount === 0}
            onClick={() => {
              setWeakModalOpen(false)
              navigate('/review/flashcards?mode=weak')
            }}
          >
            {t('review.weakModal.practiceAnki')}
          </DuoButton>
          <DuoButton
            variant="neutral"
            fullWidth
            onClick={() => setWeakModalOpen(false)}
          >
            {t('review.weakModal.close')}
          </DuoButton>
        </div>
      </dialog>
    </div>
  )
}
