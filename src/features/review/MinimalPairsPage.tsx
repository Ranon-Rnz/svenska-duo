import {
  Award,
  CheckCircle2,
  Ear,
  RotateCcw,
  Sparkles,
  Turtle,
  Volume2,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { sfxService } from '../../core/audio/sfxService'
import {
  triggerLessonCompleteHaptic,
  triggerLightHaptic,
  triggerWrongHaptic,
} from '../../core/haptics/hapticsService'
import {
  generateMinimalPairRound,
  type MinimalPairQuestion,
} from '../../core/minimalPairs/minimalPairsEngine'
import {
  completeMinimalPairRound,
  loadMinimalPairStats,
} from '../../core/minimalPairs/minimalPairsService'
import { db } from '../../data/db'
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

interface RoundFeedback {
  correct: boolean
  chosenSide: 'A' | 'B'
}

export function MinimalPairsPage() {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const navigate = useNavigate()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  const [loading, setLoading] = useState(true)
  const [questions, setQuestions] = useState<MinimalPairQuestion[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [feedback, setFeedback] = useState<RoundFeedback | null>(null)
  const [outcomes, setOutcomes] = useState<
    Array<{ pairId: string; correct: boolean }>
  >([])
  const [activeSpeed, setActiveSpeed] = useState<'normal' | 'slow' | null>(null)
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null)
  const [sessionDone, setSessionDone] = useState(false)
  const [earnedXp, setEarnedXp] = useState(0)
  const [saving, setSaving] = useState(false)

  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const exitDialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const completionSavedRef = useRef(false)

  useBackButtonHandler(() => {
    if (exitConfirmOpen) {
      setExitConfirmOpen(false)
      return true
    }
    if (!loading && !sessionDone && questions.length > 0) {
      audioService.stop()
      setExitConfirmOpen(true)
      return true
    }
    audioService.stop()
    navigate('/review')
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
    const [pairs, statsData] = await Promise.all([
      db.minimalPairs.toArray(),
      loadMinimalPairStats(),
    ])
    const round = generateMinimalPairRound(
      pairs,
      10,
      `mp-${Date.now()}`,
      statsData.statsMap,
    )
    setQuestions(round)
    setCurrentIndex(0)
    setFeedback(null)
    setOutcomes([])
    setSessionDone(false)
    setEarnedXp(0)
    setLoading(false)
  }, [])

  useEffect(() => {
    void startNewRound()
    return () => {
      audioService.stop()
    }
  }, [startNewRound])

  const currentQuestion = questions[currentIndex] ?? null

  useEffect(() => {
    if (!currentQuestion || sessionDone || loading) return
    const timer = window.setTimeout(() => {
      void audioService.playWord(
        currentQuestion.targetWord,
        currentQuestion.targetAudio,
        { speed: 'normal' },
      )
    }, 130)
    return () => {
      window.clearTimeout(timer)
    }
  }, [currentQuestion, loading, sessionDone])

  const playTargetClip = async (speed: 'normal' | 'slow') => {
    if (!currentQuestion) return
    setActiveSpeed(speed)
    await audioService.playWord(
      currentQuestion.targetWord,
      currentQuestion.targetAudio,
      { speed },
    )
    window.setTimeout(() => {
      setActiveSpeed((prev) => (prev === speed ? null : prev))
    }, 650)
  }

  const playContrastWord = async (
    key: string,
    word: string,
    audioFile: string,
  ) => {
    setActiveReplayId(key)
    await audioService.playWord(word, audioFile, { speed: 'normal' })
    window.setTimeout(() => {
      setActiveReplayId((prev) => (prev === key ? null : prev))
    }, 650)
  }

  const handleChoose = (side: 'A' | 'B') => {
    if (!currentQuestion || feedback) return
    audioService.stop()
    const isCorrect = side === currentQuestion.targetSide
    setFeedback({ correct: isCorrect, chosenSide: side })
    setOutcomes((prev) => [
      ...prev,
      { pairId: currentQuestion.pair.id, correct: isCorrect },
    ])

    if (isCorrect) {
      sfxService.playCorrectChime()
      if (hapticsEnabled) void triggerLightHaptic()
    } else {
      sfxService.playWrongThud()
      if (hapticsEnabled) void triggerWrongHaptic()
    }
  }

  const handleContinue = () => {
    if (!feedback) return
    audioService.stop()
    setFeedback(null)

    if (currentIndex + 1 >= questions.length) {
      setSessionDone(true)
      return
    }
    setCurrentIndex((idx) => idx + 1)
  }

  const correctCount = useMemo(
    () => outcomes.filter((o) => o.correct).length,
    [outcomes],
  )
  const accuracyPercent =
    outcomes.length > 0 ? Math.round((correctCount / outcomes.length) * 100) : 100

  useEffect(() => {
    if (!sessionDone || loading || completionSavedRef.current) return
    completionSavedRef.current = true
    const totalXp = accuracyPercent >= 80 ? 20 : 15
    setEarnedXp(totalXp)

    sfxService.playLessonCompleteFanfare()
    if (hapticsEnabled) void triggerLessonCompleteHaptic()

    setSaving(true)
    void completeMinimalPairRound({
      outcomes,
      xpEarned: totalXp,
    }).finally(() => {
      setSaving(false)
    })
  }, [accuracyPercent, hapticsEnabled, loading, outcomes, sessionDone])

  const handleRequestExit = () => {
    audioService.stop()
    if (sessionDone || questions.length === 0 || (currentIndex === 0 && outcomes.length === 0)) {
      navigate('/review')
      return
    }
    setExitConfirmOpen(true)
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

  const feedbackContext: FeedbackContext = {
    screen: 'minimal_pairs',
    unitId: currentQuestion?.pair.unitId,
    taskText: currentQuestion
      ? `[${currentQuestion.pair.id}] ${currentQuestion.pair.wordA} / ${currentQuestion.pair.wordB} → ${currentQuestion.targetWord}`
      : undefined,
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
          <header className="relative z-10 mb-5 flex items-center gap-3">
            <button
              type="button"
              onClick={handleRequestExit}
              aria-label={t('review.minimalPairs.exit')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1 space-y-1">
              <ProgressBar
                value={outcomes.length}
                max={Math.max(1, questions.length)}
                tone="purple"
                heightClass="h-3.5"
                label={t('review.minimalPairs.progressLabel')}
              />
              <div className="flex items-center justify-between text-[11px] font-extrabold text-[#777777] uppercase dark:text-[#AFAFAF]">
                <span className="text-duo-purple">
                  {t('review.minimalPairs.title')}
                </span>
                {questions.length > 0 && (
                  <span className="tabular-nums">
                    {Math.min(currentIndex + 1, questions.length)} /{' '}
                    {questions.length}
                  </span>
                )}
              </div>
            </div>
            <FeedbackFlagButton context={feedbackContext} />
          </header>
        )}

        {loading && (
          <div className="flex flex-1 items-center justify-center">
            <DuoCard className="w-full py-10 text-center text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('review.minimalPairs.loading')}
            </DuoCard>
          </div>
        )}

        {!loading && questions.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center space-y-4">
            <DuoCard elevated className="w-full space-y-2 py-8 text-center">
              <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
                {t('review.minimalPairs.emptyTitle')}
              </h1>
              <p className="text-sm text-[#777777] dark:text-[#AFAFAF]">
                {t('review.minimalPairs.emptyBody')}
              </p>
            </DuoCard>
            <DuoButton
              variant="purple"
              size="lg"
              fullWidth
              onClick={() => navigate('/review')}
            >
              {t('review.minimalPairs.backToReview')}
            </DuoButton>
          </div>
        )}

        {!loading && !sessionDone && currentQuestion && (
          <>
            <main className="flex-1 overflow-x-hidden pb-44">
              <motion.div
                key={currentQuestion.id}
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="space-y-6"
              >
                  <div className="space-y-1 text-center">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-duo-purple/15 px-3 py-1 text-xs font-extrabold text-duo-purple uppercase">
                      <Ear className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{currentQuestion.pair.contrastType}</span>
                    </span>
                    <h1 className="pt-2 text-xl font-extrabold text-[#3C3C3C] dark:text-white">
                      {t('review.minimalPairs.prompt')}
                    </h1>
                  </div>

                  {/* Speaker & Turtle Buttons */}
                  <div className="flex items-center justify-center gap-4 py-2">
                    <button
                      type="button"
                      onClick={() => void playTargetClip('normal')}
                      aria-label={t('review.minimalPairs.playNormal')}
                      className={cn(
                        'flex h-20 w-28 items-center justify-center gap-2 rounded-3xl border-2 border-b-[6px] border-duo-purple-lip bg-duo-purple text-[#1F1726] shadow-sm select-none transition-transform active:translate-y-[3px]',
                        activeSpeed === 'normal' && 'brightness-110',
                      )}
                    >
                      <Volume2 className="h-8 w-8" aria-hidden="true" />
                      <span className="text-sm font-extrabold uppercase">
                        1.0x
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void playTargetClip('slow')}
                      aria-label={t('review.minimalPairs.playSlow')}
                      className={cn(
                        'flex h-16 min-w-[74px] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 border-b-4 px-3 select-none transition-transform active:translate-y-[2px]',
                        activeSpeed === 'slow'
                          ? 'border-duo-blue-lip bg-duo-blue text-white'
                          : 'border-border-light bg-card-light text-duo-purple dark:border-border-dark dark:bg-card-dark',
                      )}
                    >
                      <Turtle className="h-6 w-6" aria-hidden="true" />
                      <span className="text-[11px] font-extrabold">0.72x</span>
                    </button>
                  </div>

                  {/* 2 Contrasting Swedish Word Choices */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    {(['A', 'B'] as const).map((side) => {
                      const word =
                        side === 'A'
                          ? currentQuestion.pair.wordA
                          : currentQuestion.pair.wordB
                      const ipa =
                        side === 'A'
                          ? currentQuestion.pair.ipaA
                          : currentQuestion.pair.ipaB
                      const meaning = translate(
                        side === 'A'
                          ? {
                              en: currentQuestion.pair.enA,
                              ru: currentQuestion.pair.ruA,
                            }
                          : {
                              en: currentQuestion.pair.enB,
                              ru: currentQuestion.pair.ruB,
                            },
                      ).text

                      const isTarget = currentQuestion.targetSide === side
                      const isChosen = feedback?.chosenSide === side
                      const wrongShake =
                        Boolean(feedback) && isChosen && !feedback?.correct

                      let cardClass =
                        'border-border-light bg-card-light text-[#3C3C3C] dark:border-border-dark dark:bg-card-dark dark:text-white'
                      if (feedback) {
                        if (isTarget) {
                          cardClass =
                            'border-duo-green bg-duo-green/15 text-duo-green dark:bg-duo-green/20'
                        } else if (isChosen) {
                          cardClass =
                            'border-duo-red bg-duo-red/15 text-duo-red dark:bg-duo-red/20'
                        } else {
                          cardClass =
                            'border-border-light/50 bg-card-light/50 text-[#777777] opacity-65 dark:border-border-dark/50 dark:bg-card-dark/50 dark:text-[#AFAFAF]'
                        }
                      }

                      return (
                        <motion.button
                          key={side}
                          type="button"
                          disabled={Boolean(feedback)}
                          animate={
                            wrongShake
                              ? { x: [0, -6, 6, -4, 4, 0] }
                              : { x: 0 }
                          }
                          transition={{ duration: 0.32 }}
                          onClick={() => handleChoose(side)}
                          className={cn(
                            'flex min-h-[112px] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-b-[6px] px-3 py-4 text-center select-none transition-colors',
                            !feedback && 'active:translate-y-[3px]',
                            cardClass,
                          )}
                        >
                          <span lang="sv" className="text-2xl font-extrabold">
                            {word}
                          </span>
                          {feedback && (
                            <>
                              <span className="text-xs font-bold opacity-85">
                                {ipa}
                              </span>
                              <span className="text-xs font-extrabold">
                                {meaning}
                              </span>
                            </>
                          )}
                        </motion.button>
                      )
                    })}
                  </div>
              </motion.div>
            </main>

            {/* Bottom Phonetic Feedback Drawer */}
            <AnimatePresence>
              {feedback && (
                <div
                  className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-border-light bg-canvas-light/95 backdrop-blur-sm dark:border-border-dark dark:bg-canvas-dark/95"
                  style={{
                    paddingBottom: 'max(16px, var(--safe-bottom))',
                    paddingLeft: 'max(16px, var(--safe-left))',
                    paddingRight: 'max(16px, var(--safe-right))',
                  }}
                >
                  <div className="mx-auto w-full max-w-md pt-3">
                    <motion.div
                      initial={{ y: 24, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: 24, opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      role="status"
                      aria-live="polite"
                      className={cn(
                        'space-y-3 rounded-2xl border-2 p-4',
                        feedback.correct
                          ? 'border-duo-green bg-[#E6FAD4] text-[#285C00] dark:bg-[#163010] dark:text-[#C5F79D]'
                          : 'border-duo-red bg-[#FFE3E3] text-[#8F1111] dark:bg-[#3A1618] dark:text-[#FFB3B3]',
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        {feedback.correct ? (
                          <CheckCircle2
                            className="mt-0.5 h-6 w-6 shrink-0 text-duo-green"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="mt-0.5 h-6 w-6 shrink-0 text-duo-red"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-base font-extrabold">
                            {feedback.correct
                              ? t('review.minimalPairs.correctTitle')
                              : t('review.minimalPairs.wrongTitle')}{' '}
                            {!feedback.correct && (
                              <span lang="sv" className="underline">
                                {currentQuestion.targetWord}
                              </span>
                            )}
                          </p>
                          <p className="text-xs font-semibold leading-relaxed opacity-90">
                            {
                              translate({
                                en: currentQuestion.pair.tip,
                                ru: currentQuestion.pair.tipRu,
                              }).text
                            }
                          </p>
                        </div>
                      </div>

                      {/* Tap either word to compare sounds */}
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            {
                              key: 'replay-a',
                              word: currentQuestion.pair.wordA,
                              ipa: currentQuestion.pair.ipaA,
                              audio: currentQuestion.pair.audioA,
                            },
                            {
                              key: 'replay-b',
                              word: currentQuestion.pair.wordB,
                              ipa: currentQuestion.pair.ipaB,
                              audio: currentQuestion.pair.audioB,
                            },
                          ] as const
                        ).map((w) => (
                          <button
                            key={w.key}
                            type="button"
                            onClick={() =>
                              void playContrastWord(w.key, w.word, w.audio)
                            }
                            aria-label={t('review.minimalPairs.replayWord', {
                              word: w.word,
                            })}
                            className={cn(
                              'flex min-h-[44px] items-center justify-between gap-2 rounded-xl border-2 px-3 py-1.5 text-left text-xs font-extrabold transition-colors',
                              activeReplayId === w.key
                                ? 'border-duo-blue bg-duo-blue text-white'
                                : 'border-current/25 bg-white/60 text-[#3C3C3C] dark:bg-black/25 dark:text-white',
                            )}
                          >
                            <span className="truncate">
                              <span lang="sv">{w.word}</span>{' '}
                              <span className="font-semibold opacity-75">
                                {w.ipa}
                              </span>
                            </span>
                            <Volume2
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>

                      <DuoButton
                        variant={feedback.correct ? 'green' : 'red'}
                        size="lg"
                        fullWidth
                        onClick={handleContinue}
                      >
                        {feedback.correct
                          ? t('review.minimalPairs.continue')
                          : t('review.minimalPairs.gotIt')}
                      </DuoButton>
                    </motion.div>
                  </div>
                </div>
              )}
            </AnimatePresence>
          </>
        )}

        {/* Completion Summary */}
        {!loading && sessionDone && (
          <div
            className="flex flex-1 flex-col justify-between py-6"
            style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          >
            <div className="space-y-5">
              <div className="relative text-center">
                <motion.div
                  initial={{ scale: 0.75, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                  className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-3xl bg-duo-purple/20 text-duo-purple"
                >
                  <Award className="h-11 w-11" aria-hidden="true" />
                </motion.div>
                <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
                  {t('review.minimalPairs.summaryTitle')}
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {t('review.minimalPairs.summarySubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <DuoCard elevated className="p-3 text-center">
                  <Zap
                    className="mx-auto mb-1 h-5 w-5 fill-duo-gold text-duo-gold"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-duo-gold">
                    +{earnedXp}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.minimalPairs.summaryXp')}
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
                    {t('review.minimalPairs.summaryAccuracy')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="p-3 text-center">
                  <Sparkles
                    className="mx-auto mb-1 h-5 w-5 text-duo-purple"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-duo-purple">
                    {correctCount}/{outcomes.length}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.minimalPairs.summaryCorrect')}
                  </p>
                </DuoCard>
              </div>
            </div>

            <div className="space-y-2.5 pt-6">
              <DuoButton
                variant="purple"
                size="lg"
                fullWidth
                disabled={saving}
                onClick={() => void startNewRound()}
              >
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                <span>{t('review.minimalPairs.practiceAgain')}</span>
              </DuoButton>
              <DuoButton
                variant="green"
                size="lg"
                fullWidth
                disabled={saving}
                onClick={() => navigate('/review')}
              >
                {t('review.minimalPairs.done')}
              </DuoButton>
            </div>
          </div>
        )}
      </div>

      {/* Exit Confirmation Dialog */}
      <dialog
        ref={exitDialogRef}
        aria-labelledby="mp-exit-title"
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
          id="mp-exit-title"
          className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
        >
          {t('review.minimalPairs.exitConfirmTitle')}
        </h1>
        <p className="mt-1.5 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('review.minimalPairs.exitConfirmBody')}
        </p>
        <div className="mt-5 space-y-2.5">
          <DuoButton
            variant="blue"
            fullWidth
            autoFocus
            onClick={() => setExitConfirmOpen(false)}
          >
            {t('review.minimalPairs.exitKeepGoing')}
          </DuoButton>
          <DuoButton
            variant="red"
            fullWidth
            onClick={() => {
              setExitConfirmOpen(false)
              audioService.stop()
              navigate('/review')
            }}
          >
            {t('review.minimalPairs.exitQuit')}
          </DuoButton>
        </div>
      </dialog>
    </div>
  )
}
