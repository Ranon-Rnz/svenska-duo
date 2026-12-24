import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { sfxService } from '../../core/audio/sfxService'
import { resolveSwedishWordAudio } from '../../core/audio/wordAudioMap'
import {
  computeEnEttRoundXp,
  generateEnEttQueue,
  type EnEttCardItem,
  type NounGender,
} from '../../core/enEtt/enEttEngine'
import {
  completeEnEttRound,
  loadEnEttPool,
  loadEnEttStats,
  recordEnEttMistake,
} from '../../core/enEtt/enEttService'
import { markPracticeNodeCompleted } from '../../core/fsrs'
import {
  triggerCorrectHaptic,
  triggerLessonCompleteHaptic,
  triggerWrongHaptic,
} from '../../core/haptics/hapticsService'
import type { EnEttStats } from '../../core/types/domain'
import { seedCurriculumIfNeeded } from '../../data/seed/seedData'
import { useAppStore } from '../../data/stores/useAppStore'
import type { FeedbackContext } from '../../data/feedback/feedbackService'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { useContentTranslation } from '../../ui/hooks/useContentTranslation'
import { cn } from '../../ui/utils/cn'
import { FeedbackFlagButton } from '../feedback/FeedbackFlagButton'

const SPRINT_DURATION_SECONDS = 60
const EDGE_DEADZONE_PX = 24
const SWIPE_THRESHOLD_PX = 56
const FEEDBACK_ADVANCE_MS = 650

interface CardFeedback {
  correct: boolean
  chosen: NounGender
  expected: NounGender
  fullIndefiniteForm: string
  definiteForm: string | null
}

export function EnEttSprintPage() {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const exploreMode = useAppStore((s) => s.exploreMode)

  const rawReturnTo = searchParams.get('returnTo')
  const returnTo =
    rawReturnTo === '/' || rawReturnTo === '/review' ? rawReturnTo : '/review'
  const nodeId = searchParams.get('nodeId')?.trim() || null
  const isPreview = searchParams.get('preview') === '1'

  const [loading, setLoading] = useState(true)
  const [queue, setQueue] = useState<EnEttCardItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [timeLeft, setTimeLeft] = useState(SPRINT_DURATION_SECONDS)
  const [attemptsCount, setAttemptsCount] = useState(0)
  const [correctCount, setCorrectCount] = useState(0)
  const [combo, setCombo] = useState(0)
  const [bestCombo, setBestCombo] = useState(0)
  const [feedback, setFeedback] = useState<CardFeedback | null>(null)
  const [sessionDone, setSessionDone] = useState(false)
  const [earnedXp, setEarnedXp] = useState(0)
  const [savedStats, setSavedStats] = useState<EnEttStats | null>(null)
  const [saving, setSaving] = useState(false)
  const [dragOffsetX, setDragOffsetX] = useState(0)

  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const paused = exitConfirmOpen || feedbackOpen
  const exitDialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const completionSavedRef = useRef(false)
  const pointerStartRef = useRef<{
    id: number
    x: number
    y: number
    blocked: boolean
  } | null>(null)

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

  const startNewRound = useCallback(async () => {
    setLoading(true)
    completionSavedRef.current = false
    await seedCurriculumIfNeeded()
    const [pool, prevStats] = await Promise.all([
      loadEnEttPool(exploreMode),
      loadEnEttStats(),
    ])
    const generated = generateEnEttQueue(pool, 90, `enett-${Date.now()}`)
    setQueue(generated)
    setCurrentIndex(0)
    setTimeLeft(SPRINT_DURATION_SECONDS)
    setAttemptsCount(0)
    setCorrectCount(0)
    setCombo(0)
    setBestCombo(0)
    setFeedback(null)
    setSessionDone(false)
    setEarnedXp(0)
    setSavedStats(prevStats)
    setDragOffsetX(0)
    setLoading(false)
  }, [exploreMode])

  useEffect(() => {
    void startNewRound()
    return () => {
      audioService.stop()
    }
  }, [startNewRound])

  // 60s Countdown Timer — pauses cleanly while a dialog is open
  useEffect(() => {
    if (loading || sessionDone || paused || queue.length === 0) {
      return undefined
    }
    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [paused, loading, queue.length, sessionDone])

  useEffect(() => {
    if (!loading && !sessionDone && queue.length > 0 && timeLeft === 0) {
      audioService.stop()
      setFeedback(null)
      setSessionDone(true)
    }
  }, [loading, queue.length, sessionDone, timeLeft])

  // Advance after brief feedback — pauses cleanly if exit dialog is open
  useEffect(() => {
    if (!feedback || sessionDone || paused) return undefined
    const timer = window.setTimeout(() => {
      setFeedback(null)
      setDragOffsetX(0)
      setCurrentIndex((idx) => (idx + 1 < queue.length ? idx + 1 : 0))
    }, FEEDBACK_ADVANCE_MS)
    return () => window.clearTimeout(timer)
  }, [paused, feedback, queue.length, sessionDone])

  // Persist summary once session finishes
  useEffect(() => {
    if (!sessionDone || loading || completionSavedRef.current) return
    completionSavedRef.current = true

    sfxService.playLessonCompleteFanfare()
    if (hapticsEnabled) void triggerLessonCompleteHaptic()

    if (isPreview) {
      setEarnedXp(0)
      return
    }

    const xp = computeEnEttRoundXp(correctCount, attemptsCount)
    setEarnedXp(xp)

    if (attemptsCount === 0) return

    setSaving(true)
    void (async () => {
      try {
        const res = await completeEnEttRound({
          correctCount,
          attemptsCount,
          xpEarned: xp,
        })
        setSavedStats(res.stats)
        if (nodeId) {
          await markPracticeNodeCompleted(nodeId, 0)
        }
      } finally {
        setSaving(false)
      }
    })()
  }, [attemptsCount, correctCount, hapticsEnabled, isPreview, loading, nodeId, sessionDone])

  const currentCard = queue[currentIndex] ?? null
  const bareAudioFile = useMemo(
    () => (currentCard ? resolveSwedishWordAudio(currentCard.promptWord) : undefined),
    [currentCard],
  )

  // Optional bare-word audio reveal only when a bare MP3 (without en/ett) exists
  useEffect(() => {
    if (!currentCard || !bareAudioFile || sessionDone || loading || paused) {
      return undefined
    }
    const timer = window.setTimeout(() => {
      void audioService.playWord(currentCard.promptWord, bareAudioFile, {
        speed: 'normal',
      })
    }, 90)
    return () => window.clearTimeout(timer)
  }, [bareAudioFile, currentCard, paused, loading, sessionDone])

  const handleAnswer = (chosen: NounGender) => {
    if (!currentCard || feedback || sessionDone || paused || loading) {
      return
    }
    setDragOffsetX(0)
    const isCorrect = chosen === currentCard.gender
    setAttemptsCount((c) => c + 1)

    if (isCorrect) {
      setCorrectCount((c) => c + 1)
      setCombo((prev) => {
        const next = prev + 1
        setBestCombo((b) => Math.max(b, next))
        return next
      })
      sfxService.playCorrectChime()
      if (hapticsEnabled) void triggerCorrectHaptic()
    } else {
      setCombo(0)
      sfxService.playWrongThud()
      if (hapticsEnabled) void triggerWrongHaptic()
      if (!isPreview) {
        void recordEnEttMistake(currentCard.lexeme.id)
      }
    }

    // Play full article + noun MP3 immediately; audioService aborts any prior clip cleanly.
    void audioService.playWord(
      currentCard.fullIndefiniteForm,
      currentCard.lexeme.audioFile,
      { speed: 'normal' },
    )

    setFeedback({
      correct: isCorrect,
      chosen,
      expected: currentCard.gender,
      fullIndefiniteForm: currentCard.fullIndefiniteForm,
      definiteForm: currentCard.definiteForm,
    })
  }

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (feedback || sessionDone || paused || loading) return
    const viewportWidth = window.innerWidth || 390
    const nearEdge =
      e.clientX < EDGE_DEADZONE_PX ||
      e.clientX > viewportWidth - EDGE_DEADZONE_PX
    pointerStartRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      blocked: nearEdge,
    }
    if (!nearEdge && e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore synthetic events in automated tests.
      }
    }
  }

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.blocked || start.id !== e.pointerId || feedback) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) > Math.abs(dy) * 0.9) {
      setDragOffsetX(Math.max(-110, Math.min(110, dx)))
    }
  }

  const handleCardPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    pointerStartRef.current = null
    if (!start || start.blocked || start.id !== e.pointerId || feedback) {
      setDragOffsetX(0)
      return
    }
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.15) {
      handleAnswer(dx < 0 ? 'en' : 'ett')
      return
    }
    setDragOffsetX(0)
  }

  const handleRequestExit = () => {
    audioService.stop()
    if (sessionDone || queue.length === 0) {
      navigate(returnTo)
      return
    }
    setExitConfirmOpen(true)
  }

  const handleFinishEarly = () => {
    if (attemptsCount <= 0 || sessionDone) return
    audioService.stop()
    setFeedback(null)
    setSessionDone(true)
  }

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

  const accuracyPercent =
    attemptsCount > 0 ? Math.round((correctCount / attemptsCount) * 100) : 0
  const formattedTimer = `00:${String(timeLeft).padStart(2, '0')}`
  const swipeHintSide =
    dragOffsetX <= -24 ? 'en' : dragOffsetX >= 24 ? 'ett' : null

  const feedbackContext: FeedbackContext = {
    screen: 'en_ett_sprint',
    unitId: currentCard?.lexeme.unitId,
    nodeId: nodeId ?? undefined,
    lexemeId: currentCard?.lexeme.id,
    taskText: currentCard ? currentCard.lexeme.sv : undefined,
  }

  return (
    <div
      className="flex min-h-dvh w-full flex-col bg-canvas-light text-[#3C3C3C] dark:bg-canvas-dark dark:text-white"
      style={{
        paddingTop: 'max(12px, var(--safe-top))',
        paddingLeft: 'max(16px, var(--safe-left))',
        paddingRight: 'max(16px, var(--safe-right))',
      }}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        {!sessionDone && (
          <header className="relative z-10 mb-4 flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={handleRequestExit}
              aria-label={t('review.enEttSprint.exit')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1.5">
              <div
                data-testid="sprint-timer"
                role="timer"
                aria-label={t('review.enEttSprint.timerLabel', { seconds: timeLeft })}
                className={cn(
                  'flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-sm font-extrabold tabular-nums',
                  timeLeft <= 5
                    ? 'border-duo-red bg-duo-red/15 text-duo-red'
                    : timeLeft <= 15
                      ? 'border-duo-gold bg-duo-gold/15 text-[#9A6E00] dark:text-duo-gold'
                      : 'border-duo-blue/40 bg-duo-blue/10 text-duo-blue',
                )}
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>{formattedTimer}</span>
              </div>

              <div className="flex min-h-[44px] items-center gap-1 rounded-xl border-2 border-border-light bg-card-light px-2.5 py-1.5 text-xs font-extrabold tabular-nums dark:border-border-dark dark:bg-card-dark">
                <Flame
                  className={cn(
                    'h-4 w-4',
                    combo >= 3
                      ? 'fill-duo-gold text-duo-gold'
                      : 'text-[#999999] dark:text-[#778890]',
                  )}
                  aria-hidden="true"
                />
                <span>{combo}</span>
              </div>
            </div>

            {attemptsCount > 0 ? (
              <button
                type="button"
                onClick={handleFinishEarly}
                className="min-h-[44px] rounded-xl border-2 border-border-light bg-card-light px-2 text-xs font-extrabold text-duo-blue uppercase dark:border-border-dark dark:bg-card-dark"
              >
                {t('review.enEttSprint.finishEarly')}
              </button>
            ) : (
              <span className="min-w-[44px] text-right text-xs font-extrabold tabular-nums text-[#777777] dark:text-[#AFAFAF]">
                {correctCount}/{attemptsCount}
              </span>
            )}
            <FeedbackFlagButton context={feedbackContext} onOpenChange={setFeedbackOpen} />
          </header>
        )}

        {loading && (
          <div className="flex flex-1 items-center justify-center">
            <DuoCard className="w-full py-10 text-center text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.enEttSprint.loading')}
            </DuoCard>
          </div>
        )}

        {!loading && !sessionDone && currentCard && (
          <main
            className="flex flex-1 flex-col justify-between pb-6"
            style={{ paddingBottom: 'max(24px, var(--safe-bottom))' }}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#777777] dark:text-[#AFAFAF]">
                <span className="text-duo-blue uppercase">
                  {t('review.enEttSprint.title')}
                </span>
                <span className="tabular-nums">
                  {t('review.enEttSprint.scoreCounter', {
                    correct: correctCount,
                    attempts: attemptsCount,
                  })}
                </span>
              </div>

              {/* Swipe-confined Card Area */}
              <div
                data-testid="en-ett-card"
                onPointerDown={handleCardPointerDown}
                onPointerMove={handleCardPointerMove}
                onPointerUp={handleCardPointerEnd}
                onPointerCancel={handleCardPointerEnd}
                style={{
                  touchAction: 'pan-y',
                  overscrollBehaviorX: 'contain',
                  transform: `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.04}deg)`,
                  transition:
                    dragOffsetX === 0 ? 'transform 160ms ease-out' : 'none',
                }}
                className="select-none"
              >
                <DuoCard
                  elevated
                  className={cn(
                    'relative flex min-h-[230px] flex-col items-center justify-center gap-3 p-6 text-center transition-colors',
                    swipeHintSide === 'en' && 'border-duo-blue bg-duo-blue/10',
                    swipeHintSide === 'ett' && 'border-duo-purple bg-duo-purple/10',
                    feedback?.correct === true &&
                      'border-duo-green bg-duo-green/10',
                    feedback?.correct === false &&
                      'border-duo-red bg-duo-red/10 animate-duo-shake',
                  )}
                >
                  <div className="flex w-full items-center justify-between text-[11px] font-extrabold tracking-wide uppercase">
                    <span
                      className={cn(
                        'rounded-lg px-2 py-0.5 transition-opacity',
                        swipeHintSide === 'en'
                          ? 'bg-duo-blue text-white opacity-100'
                          : 'text-duo-blue/70 opacity-75',
                      )}
                    >
                      ← EN
                    </span>
                    <span
                      className={cn(
                        'rounded-lg px-2 py-0.5 transition-opacity',
                        swipeHintSide === 'ett'
                          ? 'bg-duo-purple text-white opacity-100'
                          : 'text-duo-purple/80 opacity-75',
                      )}
                    >
                      ETT →
                    </span>
                  </div>

                  <p className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                    {t('review.enEttSprint.prompt')}
                  </p>

                  <h1
                    lang="sv"
                    data-testid="en-ett-prompt-word"
                    className="text-4xl font-extrabold tracking-tight text-[#3C3C3C] dark:text-white"
                  >
                    {currentCard.promptWord}
                  </h1>

                  <p className="text-base font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {translate(currentCard.lexeme).text}
                  </p>

                  {bareAudioFile && !feedback && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        void audioService.playWord(
                          currentCard.promptWord,
                          bareAudioFile,
                          { speed: 'normal' },
                        )
                      }}
                      aria-label={t('review.enEttSprint.playWord')}
                      className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-border-light bg-canvas-light px-3 py-1.5 text-xs font-extrabold text-duo-blue dark:border-border-dark dark:bg-canvas-dark"
                    >
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t('review.enEttSprint.listen')}</span>
                    </button>
                  )}
                </DuoCard>
              </div>

              {/* Instant Feedback Pill */}
              <div className="min-h-[76px]">
                <AnimatePresence mode="wait">
                  {feedback && (
                    <motion.div
                      key={`${currentIndex}-${feedback.fullIndefiniteForm}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.14 }}
                      role="status"
                      aria-live="polite"
                      data-testid="en-ett-feedback"
                      className={cn(
                        'flex items-center gap-3 rounded-2xl border-2 px-4 py-3',
                        feedback.correct
                          ? 'border-duo-green bg-[#E6FAD4] text-[#285C00] dark:bg-[#163010] dark:text-[#C5F79D]'
                          : 'border-duo-red bg-[#FFE3E3] text-[#8F1111] dark:bg-[#3A1618] dark:text-[#FFB3B3]',
                      )}
                    >
                      {feedback.correct ? (
                        <CheckCircle2
                          className="h-6 w-6 shrink-0 text-duo-green"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="h-6 w-6 shrink-0 text-duo-red"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold">
                          <span lang="sv">{feedback.fullIndefiniteForm}</span>
                          {feedback.definiteForm ? (
                            <span lang="sv" className="opacity-85">
                              {' '}
                              → {feedback.definiteForm}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs font-semibold opacity-85">
                          {feedback.correct
                            ? t('review.enEttSprint.correctTag')
                            : t('review.enEttSprint.wrongTag', {
                                article: feedback.expected.toUpperCase(),
                              })}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Fast EN / ETT Tap Buttons */}
            <div className="space-y-2.5 pt-2">
              <p className="text-center text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                {t('review.enEttSprint.swipeHint')}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <DuoButton
                  variant="blue"
                  size="lg"
                  disabled={Boolean(feedback)}
                  onClick={() => handleAnswer('en')}
                  className="min-h-[60px] text-lg tracking-wide"
                >
                  EN
                </DuoButton>
                <DuoButton
                  variant="purple"
                  size="lg"
                  disabled={Boolean(feedback)}
                  onClick={() => handleAnswer('ett')}
                  className="min-h-[60px] text-lg tracking-wide"
                >
                  ETT
                </DuoButton>
              </div>
            </div>
          </main>
        )}

        {/* Completion Summary */}
        {!loading && sessionDone && (
          <div
            className="flex flex-1 flex-col justify-between py-6"
            style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          >
            <div className="space-y-5">
              <div className="text-center">
                <motion.div
                  initial={{ scale: 0.75, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                  className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-3xl bg-duo-blue/20 text-duo-blue"
                >
                  <Award className="h-11 w-11" aria-hidden="true" />
                </motion.div>
                <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
                  {isPreview
                    ? t('lesson.complete.titlePreview')
                    : t('review.enEttSprint.summaryTitle')}
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {isPreview
                    ? t('lesson.complete.subtitlePreview')
                    : t('review.enEttSprint.summarySubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <DuoCard elevated className="p-3 text-center">
                  <Zap
                    className="mx-auto mb-1 h-5 w-5 fill-duo-gold text-duo-gold"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-duo-gold">
                    +{earnedXp}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.enEttSprint.summaryXp')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="p-3 text-center">
                  <CheckCircle2
                    className="mx-auto mb-1 h-5 w-5 text-duo-green"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-duo-green">
                    {accuracyPercent}%
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.enEttSprint.summaryAccuracy')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="p-3 text-center">
                  <Sparkles
                    className="mx-auto mb-1 h-5 w-5 text-duo-blue"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-duo-blue">
                    {correctCount}/{attemptsCount}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.enEttSprint.summaryScore')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="p-3 text-center">
                  <Flame
                    className="mx-auto mb-1 h-5 w-5 fill-duo-gold text-duo-gold"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-[#3C3C3C] dark:text-white">
                    {Math.max(bestCombo, combo)} · {savedStats?.bestScore ?? correctCount}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.enEttSprint.summaryStreakBest')}
                  </p>
                </DuoCard>
              </div>
            </div>

            <div className="space-y-2.5 pt-6">
              <DuoButton
                variant="blue"
                size="lg"
                fullWidth
                disabled={saving}
                onClick={() => void startNewRound()}
              >
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                <span>{t('review.enEttSprint.playAgain')}</span>
              </DuoButton>
              <DuoButton
                variant="green"
                size="lg"
                fullWidth
                disabled={saving}
                onClick={() => navigate(returnTo)}
              >
                {returnTo === '/'
                  ? t('lesson.backToPath')
                  : t('review.enEttSprint.done')}
              </DuoButton>
            </div>
          </div>
        )}
      </div>

      {/* Exit Confirmation Dialog (pauses 60s timer while open) */}
      <dialog
        ref={exitDialogRef}
        aria-labelledby="enett-exit-title"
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
          id="enett-exit-title"
          className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
        >
          {t('review.enEttSprint.exitConfirmTitle')}
        </h1>
        <p className="mt-1.5 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('review.enEttSprint.exitConfirmBody')}
        </p>
        <div className="mt-5 space-y-2.5">
          <DuoButton
            variant="blue"
            fullWidth
            autoFocus
            onClick={() => setExitConfirmOpen(false)}
          >
            {t('review.enEttSprint.exitKeepGoing')}
          </DuoButton>
          <DuoButton
            variant="red"
            fullWidth
            onClick={() => {
              setExitConfirmOpen(false)
              audioService.stop()
              navigate(returnTo)
            }}
          >
            {t('review.enEttSprint.exitQuit')}
          </DuoButton>
        </div>
      </dialog>
    </div>
  )
}
