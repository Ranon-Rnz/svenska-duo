import {
  CheckCircle2,
  Eye,
  Flame,
  RotateCcw,
  Sparkles,
  Turtle,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import { motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { sfxService } from '../../core/audio/sfxService'
import {
  getDueQueue,
  getPracticeAheadQueue,
  getWeakWords,
  markPracticeNodeCompleted,
  previewRatings,
  submitReview,
  type QueuedFlashcardItem,
  type RatingPreview,
} from '../../core/fsrs'
import {
  triggerLessonCompleteHaptic,
  triggerLightHaptic,
  triggerSelectionHaptic,
  triggerWrongHaptic,
} from '../../core/haptics/hapticsService'
import type { FsrsRatingKey, Lexeme } from '../../core/types/domain'
import { seedCurriculumIfNeeded } from '../../data/seed/seedData'
import { useAppStore } from '../../data/stores/useAppStore'
import type { FeedbackContext } from '../../data/feedback/feedbackService'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { ProgressBar } from '../../ui/components/ProgressBar'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { useContentTranslation } from '../../ui/hooks/useContentTranslation'
import { cn } from '../../ui/utils/cn'
import { FeedbackFlagButton } from '../feedback/FeedbackFlagButton'

type FlashcardMode = 'due' | 'weak' | 'ahead'

const RATING_STYLES: Record<
  FsrsRatingKey,
  { variant: 'red' | 'gold' | 'green' | 'blue'; labelKey: string }
> = {
  again: { variant: 'red', labelKey: 'review.ratingAgain' },
  hard: { variant: 'gold', labelKey: 'review.ratingHard' },
  good: { variant: 'green', labelKey: 'review.ratingGood' },
  easy: { variant: 'blue', labelKey: 'review.ratingEasy' },
}

function formatInflections(lexeme: Lexeme): string | null {
  const inf = lexeme.inflections
  const parts: string[] = []
  if (lexeme.partOfSpeech === 'noun') {
    parts.push(lexeme.sv)
    if (inf.definite) parts.push(inf.definite)
    if (inf.plural) parts.push(inf.plural)
    if (inf.definitePlural) parts.push(inf.definitePlural)
  } else if (lexeme.partOfSpeech === 'verb') {
    parts.push(lexeme.sv)
    if (inf.present) parts.push(inf.present)
    if (inf.past) parts.push(inf.past)
    if (inf.supine) parts.push(inf.supine)
    if (inf.imperative) parts.push(inf.imperative)
  } else if (lexeme.partOfSpeech === 'adjective') {
    parts.push(lexeme.sv)
    if (inf.neuter) parts.push(inf.neuter)
    if (inf.pluralAdj) parts.push(inf.pluralAdj)
  }
  return parts.length > 1 ? parts.join(' · ') : null
}

export function FlashcardsPage() {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  const rawMode = searchParams.get('mode')
  const mode: FlashcardMode =
    rawMode === 'weak' ? 'weak' : rawMode === 'ahead' ? 'ahead' : 'due'
  const rawReturnTo = searchParams.get('returnTo')
  const returnTo =
    rawReturnTo === '/' || rawReturnTo === '/review' ? rawReturnTo : '/review'
  const nodeId = searchParams.get('nodeId')?.trim() || null
  const isPreview = searchParams.get('preview') === '1'

  const [loading, setLoading] = useState(true)
  const [queue, setQueue] = useState<QueuedFlashcardItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [showGenderHint, setShowGenderHint] = useState(false)
  const [autoPlay, setAutoPlay] = useState(true)
  const [previews, setPreviews] = useState<RatingPreview[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [activeAudioKey, setActiveAudioKey] = useState<string | null>(null)

  const [sessionDone, setSessionDone] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)
  const [correctCount, setCorrectCount] = useState(0)
  const [xpEarned, setXpEarned] = useState(0)
  const [latestStreak, setLatestStreak] = useState(0)
  const [missedItems, setMissedItems] = useState<QueuedFlashcardItem[]>([])

  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const exitDialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const practiceNodeSavedRef = useRef(false)

  useBackButtonHandler(() => {
    if (exitConfirmOpen) {
      setExitConfirmOpen(false)
      return true
    }
    if (!loading && !sessionDone && queue.length > 0) {
      audioService.stop()
      setExitConfirmOpen(true)
      return true
    }
    audioService.stop()
    navigate(returnTo)
    return true
  }, true)

  useEffect(() => {
    const dialog = exitDialogRef.current
    if (!dialog) return
    if (exitConfirmOpen && !dialog.open) {
      dialog.showModal()
    } else if (!exitConfirmOpen && dialog.open) {
      dialog.close()
    }
  }, [exitConfirmOpen])

  const loadQueue = useCallback(async () => {
    setLoading(true)
    practiceNodeSavedRef.current = false
    await seedCurriculumIfNeeded()
    let loaded: QueuedFlashcardItem[]
    if (mode === 'weak') {
      loaded = await getWeakWords(15)
    } else if (mode === 'ahead') {
      loaded = await getPracticeAheadQueue(10)
    } else {
      const due = await getDueQueue(15)
      loaded = due.length > 0 ? due : await getPracticeAheadQueue(10)
    }
    setQueue(loaded)
    setCurrentIndex(0)
    setFlipped(false)
    setShowGenderHint(false)
    setSessionDone(false)
    setReviewedCount(0)
    setCorrectCount(0)
    setXpEarned(0)
    setMissedItems([])
    setLoading(false)
  }, [mode])

  useEffect(() => {
    void loadQueue()
    return () => {
      audioService.stop()
    }
  }, [loadQueue])

  const currentItem = queue[currentIndex] ?? null

  useEffect(() => {
    let cancelled = false
    if (!currentItem || sessionDone) {
      setPreviews([])
      return
    }
    void previewRatings(currentItem.card, new Date()).then((items) => {
      if (!cancelled) setPreviews(items)
    })
    return () => {
      cancelled = true
    }
  }, [currentItem, sessionDone])

  useEffect(() => {
    if (!currentItem || sessionDone || !autoPlay) return
    const timer = window.setTimeout(() => {
      void audioService.playWord(currentItem.lexeme.sv, currentItem.lexeme.audioFile, {
        speed: 'normal',
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [autoPlay, currentItem, sessionDone])

  const playClip = async (
    key: string,
    textSv: string,
    audioFile: string,
    speed: 'normal' | 'slow',
  ) => {
    if (hapticsEnabled) void triggerSelectionHaptic()
    setActiveAudioKey(key)
    await audioService.playWord(textSv, audioFile, { speed })
    window.setTimeout(() => {
      setActiveAudioKey((prev) => (prev === key ? null : prev))
    }, 650)
  }

  const handleFlipCard = () => {
    if (submitting) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    sfxService.playTapClick()
    setFlipped((prev) => !prev)
  }

  const handleCardSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    if (target?.closest('button, a, input, [role="button"]')) {
      return
    }
    handleFlipCard()
  }

  const handleRate = async (rating: FsrsRatingKey) => {
    if (!currentItem || submitting) return
    setSubmitting(true)
    if (hapticsEnabled) {
      if (rating === 'again') void triggerWrongHaptic()
      else void triggerLightHaptic()
    }
    audioService.stop()

    try {
      if (isPreview) {
        setReviewedCount((n) => n + 1)
        setXpEarned(0)
        if (rating === 'again') {
          setMissedItems((prev) => [...prev, currentItem])
        } else {
          setCorrectCount((c) => c + 1)
        }
        if (currentIndex + 1 >= queue.length) {
          sfxService.playLessonCompleteFanfare()
          if (hapticsEnabled) void triggerLessonCompleteHaptic()
          setSessionDone(true)
        } else {
          setCurrentIndex((idx) => idx + 1)
          setFlipped(false)
          setShowGenderHint(false)
        }
        return
      }

      const result = await submitReview(currentItem.lexeme.id, rating, new Date())
      setReviewedCount((n) => n + 1)
      setXpEarned((xp) => xp + result.xpEarned)
      setLatestStreak(result.userStats.streakDays)

      if (rating === 'again') {
        setMissedItems((prev) => [
          ...prev,
          { lexeme: currentItem.lexeme, card: result.card },
        ])
      } else {
        setCorrectCount((c) => c + 1)
      }

      if (currentIndex + 1 >= queue.length) {
        sfxService.playLessonCompleteFanfare()
        if (hapticsEnabled) void triggerLessonCompleteHaptic()
        setSessionDone(true)
      } else {
        setCurrentIndex((idx) => idx + 1)
        setFlipped(false)
        setShowGenderHint(false)
      }
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (
      !sessionDone ||
      isPreview ||
      !nodeId ||
      reviewedCount <= 0 ||
      practiceNodeSavedRef.current
    ) {
      return
    }
    practiceNodeSavedRef.current = true
    setSaving(true)
    void markPracticeNodeCompleted(nodeId, 0).finally(() => {
      setSaving(false)
    })
  }, [isPreview, nodeId, reviewedCount, sessionDone])

  const handleExit = () => {
    audioService.stop()
    if (reviewedCount > 0 && !sessionDone) {
      setSessionDone(true)
      return
    }
    navigate(returnTo)
  }

  const handlePracticeMissed = () => {
    if (missedItems.length === 0) return
    setQueue(missedItems)
    setCurrentIndex(0)
    setFlipped(false)
    setShowGenderHint(false)
    setSessionDone(false)
    setReviewedCount(0)
    setCorrectCount(0)
    setXpEarned(0)
    setMissedItems([])
  }

  const previewMap = useMemo(
    () => new Map(previews.map((p) => [p.rating, p])),
    [previews],
  )

  const inflectionsLine = currentItem
    ? formatInflections(currentItem.lexeme)
    : null

  const modeLabel =
    mode === 'weak'
      ? t('review.flashcards.modeWeak')
      : mode === 'ahead'
        ? t('review.flashcards.modeAhead')
        : t('review.flashcards.modeDue')

  const accuracyPercent =
    reviewedCount > 0 ? Math.round((correctCount / reviewedCount) * 100) : 100

  const isPointerOutsideExitDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = exitDialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  const feedbackContext: FeedbackContext = {
    screen: 'flashcards',
    unitId: currentItem?.lexeme.unitId,
    nodeId: nodeId ?? undefined,
    lexemeId: currentItem?.lexeme.id,
    taskText: currentItem ? `${currentItem.lexeme.sv} — ${currentItem.lexeme.en}` : undefined,
  }

  return (
    <div
      className="flex min-h-dvh w-full flex-col bg-canvas-light text-[#3C3C3C] dark:bg-canvas-dark dark:text-white"
      style={{
        paddingTop: 'max(12px, var(--safe-top))',
        paddingBottom: 'max(16px, var(--safe-bottom))',
        paddingLeft: 'max(16px, var(--safe-left))',
        paddingRight: 'max(16px, var(--safe-right))',
      }}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        {/* Distraction-Free Top Bar */}
        <header className="mb-4 flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExit}
            aria-label={
              reviewedCount > 0 && !sessionDone
                ? t('review.flashcards.finishEarly')
                : t('review.flashcards.exit')
            }
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <ProgressBar
              value={reviewedCount}
              max={Math.max(1, queue.length)}
              tone="green"
              heightClass="h-3.5"
              label={modeLabel}
            />
            <div className="flex items-center justify-between text-[11px] font-extrabold text-[#777777] uppercase dark:text-[#AFAFAF]">
              <span>{modeLabel}</span>
              {queue.length > 0 && (
                <span className="tabular-nums">
                  {t('review.flashcards.cardProgress', {
                    current: sessionDone
                      ? reviewedCount
                      : Math.min(currentIndex + 1, queue.length),
                    total: queue.length,
                  })}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAutoPlay((prev) => !prev)}
            aria-pressed={autoPlay}
            aria-label={
              autoPlay
                ? t('review.flashcards.autoPlayOn')
                : t('review.flashcards.autoPlayOff')
            }
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 transition-colors',
              autoPlay
                ? 'border-duo-blue/50 bg-duo-blue/15 text-duo-blue'
                : 'border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]',
            )}
          >
            {autoPlay ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          <FeedbackFlagButton context={feedbackContext} />
        </header>

        {/* Loading State */}
        {loading && (
          <div className="flex flex-1 items-center justify-center">
            <DuoCard className="w-full py-10 text-center text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.flashcards.loading')}
            </DuoCard>
          </div>
        )}

        {/* Empty State */}
        {!loading && queue.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center space-y-4">
            <DuoCard elevated className="w-full space-y-2 py-8 text-center">
              <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
                {t('review.flashcards.emptyTitle')}
              </h1>
              <p className="text-sm text-[#777777] dark:text-[#AFAFAF]">
                {t('review.flashcards.emptyBody')}
              </p>
            </DuoCard>
            <DuoButton
              variant="blue"
              size="lg"
              fullWidth
              onClick={() => navigate(returnTo)}
            >
              {returnTo === '/'
                ? t('lesson.backToPath')
                : t('review.flashcards.backToReview')}
            </DuoButton>
          </div>
        )}

        {/* Session Summary Screen */}
        {!loading && sessionDone && (
          <div className="flex flex-1 flex-col justify-between py-4">
            <div className="space-y-4">
              <div className="text-center">
                <motion.div
                  initial={{ scale: 0.75, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                  className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-duo-green/20 text-duo-green"
                >
                  <CheckCircle2 className="h-10 w-10" aria-hidden="true" />
                </motion.div>
                <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
                  {isPreview
                    ? t('lesson.complete.titlePreview')
                    : t('review.flashcards.summaryTitle')}
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {isPreview
                    ? t('lesson.complete.subtitlePreview')
                    : t('review.flashcards.summarySubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <DuoCard elevated className="text-center">
                  <Sparkles
                    className="mx-auto mb-1 h-5 w-5 text-duo-blue"
                    aria-hidden="true"
                  />
                  <p className="text-2xl font-extrabold tabular-nums text-duo-blue">
                    {reviewedCount}
                  </p>
                  <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.flashcards.summaryCards')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="text-center">
                  <CheckCircle2
                    className="mx-auto mb-1 h-5 w-5 text-duo-green"
                    aria-hidden="true"
                  />
                  <p className="text-2xl font-extrabold tabular-nums text-duo-green">
                    {accuracyPercent}%
                  </p>
                  <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.flashcards.summaryAccuracy')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="text-center">
                  <Zap
                    className="mx-auto mb-1 h-5 w-5 fill-duo-gold text-duo-gold"
                    aria-hidden="true"
                  />
                  <p className="text-2xl font-extrabold tabular-nums text-duo-gold">
                    +{xpEarned}
                  </p>
                  <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.flashcards.summaryXp')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="text-center">
                  <Flame
                    className="mx-auto mb-1 h-5 w-5 fill-duo-gold text-duo-gold"
                    aria-hidden="true"
                  />
                  <p className="text-2xl font-extrabold tabular-nums text-[#3C3C3C] dark:text-white">
                    {latestStreak}
                  </p>
                  <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.flashcards.summaryStreak')}
                  </p>
                </DuoCard>
              </div>
            </div>

            <div className="space-y-3 pt-6">
              {missedItems.length > 0 && (
                <DuoButton
                  variant="gold"
                  size="lg"
                  fullWidth
                  disabled={saving}
                  onClick={handlePracticeMissed}
                >
                  <RotateCcw className="h-5 w-5" aria-hidden="true" />
                  <span>
                    {t('review.flashcards.reviewMissed', {
                      count: missedItems.length,
                    })}
                  </span>
                </DuoButton>
              )}
              <DuoButton
                variant="green"
                size="lg"
                fullWidth
                disabled={saving}
                onClick={() => navigate(returnTo)}
              >
                {returnTo === '/'
                  ? t('lesson.backToPath')
                  : t('review.flashcards.done')}
              </DuoButton>
            </div>
          </div>
        )}

        {/* Active Flashcard View with 3D Flip + Instant 1-Tap FSRS Grading */}
        {!loading && !sessionDone && currentItem && (
          <div className="flex flex-1 flex-col justify-between gap-4">
            <div className="perspective-1000 flex flex-1 flex-col">
              <motion.div
                key={`${currentItem.lexeme.id}-${flipped ? 'back' : 'front'}`}
                initial={{
                  rotateY: flipped ? -20 : 20,
                  scale: 0.98,
                  opacity: 0.5,
                }}
                animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                onClick={handleCardSurfaceClick}
                className="preserve-3d flex flex-1 cursor-pointer flex-col"
              >
                  <DuoCard
                    elevated
                    className="flex flex-1 flex-col justify-between gap-5 p-5"
                  >
                    {/* Header & Word */}
                    <div className="space-y-4 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="rounded-lg bg-duo-blue/15 px-2.5 py-1 text-xs font-extrabold text-duo-blue uppercase">
                          {currentItem.lexeme.partOfSpeech}
                        </span>
                        {currentItem.lexeme.gender && !flipped && (
                          <button
                            type="button"
                            onClick={() => setShowGenderHint((prev) => !prev)}
                            className="min-h-[44px] rounded-xl border-2 border-border-light px-3 text-xs font-extrabold text-[#777777] dark:border-border-dark dark:text-[#AFAFAF]"
                          >
                            {showGenderHint
                              ? t('review.flashcards.hideGenderHint')
                              : t('review.flashcards.showGenderHint')}
                          </button>
                        )}
                        {(flipped || showGenderHint) && currentItem.lexeme.gender && (
                          <span
                            className={cn(
                              'rounded-lg px-2.5 py-1 text-xs font-extrabold uppercase',
                              currentItem.lexeme.gender === 'en'
                                ? 'bg-duo-blue/15 text-duo-blue'
                                : 'bg-duo-purple/20 text-duo-purple',
                            )}
                          >
                            {currentItem.lexeme.gender}
                          </span>
                        )}
                      </div>

                      {/* Big Swedish Word */}
                      <div className="pt-1">
                        <h1
                          lang="sv"
                          className="text-3xl font-extrabold tracking-tight text-[#3C3C3C] dark:text-white"
                        >
                          {currentItem.lexeme.sv}
                        </h1>
                        <p className="mt-1 text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
                          {currentItem.lexeme.ipa}
                        </p>
                      </div>

                      {/* Normal & Turtle Audio Buttons */}
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <DuoButton
                          variant="blue"
                          size="md"
                          className="whitespace-nowrap"
                          onClick={() =>
                            void playClip(
                              'front-normal',
                              currentItem.lexeme.sv,
                              currentItem.lexeme.audioFile,
                              'normal',
                            )
                          }
                        >
                          <Volume2 className="h-5 w-5" aria-hidden="true" />
                          <span>{t('review.flashcards.playNormal')}</span>
                        </DuoButton>

                        <DuoButton
                          variant={
                            activeAudioKey === 'front-slow' ? 'purple' : 'neutral'
                          }
                          size="md"
                          className="whitespace-nowrap"
                          onClick={() =>
                            void playClip(
                              'front-slow',
                              currentItem.lexeme.sv,
                              currentItem.lexeme.audioFile,
                              'slow',
                            )
                          }
                        >
                          <Turtle className="h-5 w-5" aria-hidden="true" />
                          <span>{t('review.flashcards.playSlow')}</span>
                        </DuoButton>
                      </div>
                    </div>

                    {/* Front Reveal Trigger OR Back Answer */}
                    {!flipped ? (
                      <div className="space-y-2.5 border-t-2 border-dashed border-border-light pt-4 text-center dark:border-border-dark">
                        <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                          {t('review.flashcards.tapPrompt')}
                        </p>
                        <DuoButton
                          variant="neutral"
                          size="md"
                          fullWidth
                          withHaptic={false}
                          onClick={handleFlipCard}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          <span>{t('review.flashcards.showAnswer')}</span>
                        </DuoButton>
                      </div>
                    ) : (
                      <div className="space-y-4 border-t-2 border-border-light pt-4 dark:border-border-dark">
                        <div className="text-center">
                          <p className="text-2xl font-extrabold text-duo-green">
                            {translate(currentItem.lexeme).text}
                          </p>
                          {inflectionsLine && (
                            <p className="mt-1 text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                              {t('review.flashcards.inflectionsLabel')}:{' '}
                              <span
                                lang="sv"
                                className="text-[#3C3C3C] dark:text-white"
                              >
                                {inflectionsLine}
                              </span>
                            </p>
                          )}
                        </div>

                        {/* Natural Phrase Chunks */}
                        <div className="space-y-2">
                          <p className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                            {t('review.flashcards.chunksLabel')}
                          </p>
                          {currentItem.lexeme.chunks.map((chunk) => (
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
                                  {translate(chunk).text}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void playClip(
                                      `${chunk.id}-normal`,
                                      chunk.sv,
                                      chunk.audioFile,
                                      'normal',
                                    )
                                  }
                                  aria-label={t('review.flashcards.playChunkNormal', {
                                    text: chunk.sv,
                                  })}
                                  className={cn(
                                    'flex h-11 w-12 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                                    activeAudioKey === `${chunk.id}-normal`
                                      ? 'border-duo-blue-lip bg-duo-blue text-white'
                                      : 'border-border-light bg-card-light text-duo-blue dark:border-border-dark dark:bg-card-dark',
                                  )}
                                >
                                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void playClip(
                                      `${chunk.id}-slow`,
                                      chunk.sv,
                                      chunk.audioFile,
                                      'slow',
                                    )
                                  }
                                  aria-label={t('review.flashcards.playChunkSlow', {
                                    text: chunk.sv,
                                  })}
                                  className={cn(
                                    'flex h-11 w-12 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                                    activeAudioKey === `${chunk.id}-slow`
                                      ? 'border-duo-purple-lip bg-duo-purple text-[#1F1726]'
                                      : 'border-border-light bg-card-light text-duo-purple dark:border-border-dark dark:bg-card-dark',
                                  )}
                                >
                                  <Turtle className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </DuoCard>
              </motion.div>
            </div>

            {/* Always-Visible 4 FSRS Rating Buttons (Instant 1-Tap Grading) */}
            <div className="space-y-2">
              <p className="text-center text-xs font-extrabold text-[#777777] dark:text-[#AFAFAF]">
                {t('review.flashcards.ratePrompt')}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {(['again', 'hard', 'good', 'easy'] as const).map((rating) => {
                  const meta = RATING_STYLES[rating]
                  const preview = previewMap.get(rating)
                  return (
                    <DuoButton
                      key={rating}
                      variant={meta.variant}
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleRate(rating)}
                      className="min-h-[58px] flex-col gap-0.5 px-1.5 py-2"
                    >
                      <span className="text-xs font-extrabold">
                        {t(meta.labelKey)}
                      </span>
                      <span className="text-[11px] font-bold opacity-90 normal-case">
                        {preview?.label ?? '—'}
                      </span>
                    </DuoButton>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Hardware Back Exit Confirmation Dialog */}
      <dialog
        ref={exitDialogRef}
        aria-labelledby="flashcard-exit-title"
        closedby="any"
        onClose={() => setExitConfirmOpen(false)}
        onPointerDown={(e) => {
          pressedOutsideRef.current = isPointerOutsideExitDialog(e)
        }}
        onPointerUp={(e) => {
          if (pressedOutsideRef.current && isPointerOutsideExitDialog(e)) {
            setExitConfirmOpen(false)
          }
          pressedOutsideRef.current = false
        }}
        className="m-auto w-[calc(100%-24px)] max-w-sm rounded-3xl border-2 border-border-light bg-canvas-light p-5 text-[#3C3C3C] shadow-2xl dark:border-border-dark dark:bg-canvas-dark dark:text-white"
      >
        <h1
          id="flashcard-exit-title"
          className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
        >
          {t('review.flashcards.exitConfirmTitle')}
        </h1>
        <p className="mt-1.5 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('review.flashcards.exitConfirmBody')}
        </p>
        <div className="mt-5 space-y-2.5">
          <DuoButton
            variant="blue"
            fullWidth
            autoFocus
            onClick={() => setExitConfirmOpen(false)}
          >
            {t('review.flashcards.exitKeepGoing')}
          </DuoButton>
          <DuoButton
            variant="red"
            fullWidth
            onClick={() => {
              setExitConfirmOpen(false)
              handleExit()
            }}
          >
            {t('review.flashcards.exitQuit')}
          </DuoButton>
        </div>
      </dialog>
    </div>
  )
}
