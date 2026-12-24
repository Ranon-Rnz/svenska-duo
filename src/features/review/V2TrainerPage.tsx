import {
  ArrowRight,
  Award,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { sfxService } from '../../core/audio/sfxService'
import { playTileTap } from '../../core/audio/tileAudio'
import { markPracticeNodeCompleted } from '../../core/fsrs'
import {
  triggerCorrectHaptic,
  triggerLessonCompleteHaptic,
  triggerSelectionHaptic,
  triggerWrongHaptic,
} from '../../core/haptics/hapticsService'
import type { V2Stats } from '../../core/types/domain'
import {
  computeV2RoundXp,
  generateV2Session,
  gradeV2Assembly,
  type V2GradeResult,
  type V2Question,
  type V2TileToken,
} from '../../core/v2/v2Engine'
import { completeV2Round, loadV2Stats, V2_DRILLS } from '../../core/v2/v2Service'
import { useAppStore } from '../../data/stores/useAppStore'
import type { FeedbackContext } from '../../data/feedback/feedbackService'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { ProgressBar } from '../../ui/components/ProgressBar'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { useContentTranslation } from '../../ui/hooks/useContentTranslation'
import { cn } from '../../ui/utils/cn'
import { FeedbackFlagButton } from '../feedback/FeedbackFlagButton'

const V2_ROUND_LENGTH = 8
const TILE_SPRING = { type: 'spring' as const, stiffness: 520, damping: 36 }

const BIFF_ADVERBS = new Set([
  'inte',
  'alltid',
  'aldrig',
  'ofta',
  'redan',
  'gärna',
  'kanske',
  'faktiskt',
  'verkligen',
  'förmodligen',
  'egentligen',
])

function splitBiffRest(rest: string): { adv: string | null; tail: string } {
  const parts = rest.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { adv: null, tail: '' }
  const firstClean = parts[0]
    .toLowerCase()
    .replace(/^[.,!?;:"'()—–-]+|[.,!?;:"'()—–-]+$/g, '')
  if (BIFF_ADVERBS.has(firstClean)) {
    return { adv: parts[0], tail: parts.slice(1).join(' ') }
  }
  return { adv: null, tail: rest }
}

export function V2TrainerPage() {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  const rawReturnTo = searchParams.get('returnTo')
  const returnTo =
    rawReturnTo === '/' || rawReturnTo === '/review' ? rawReturnTo : '/review'
  const nodeId = searchParams.get('nodeId')?.trim() || null
  const isPreview = searchParams.get('preview') === '1'

  const [questions, setQuestions] = useState<V2Question[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [selectedTokenIds, setSelectedTokenIds] = useState<string[]>([])
  const [gradeResult, setGradeResult] = useState<V2GradeResult | null>(null)
  const [outcomes, setOutcomes] = useState<boolean[]>([])
  const [sessionDone, setSessionDone] = useState(false)
  const [earnedXp, setEarnedXp] = useState(0)
  const [savedStats, setSavedStats] = useState<V2Stats | null>(null)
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
    if (!sessionDone && questions.length > 0 && (currentIndex > 0 || outcomes.length > 0 || selectedTokenIds.length > 0)) {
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
    completionSavedRef.current = false
    const [rawSession, prevStats] = await Promise.all([
      Promise.resolve(
        generateV2Session(V2_DRILLS, V2_ROUND_LENGTH, `v2-${Date.now()}`),
      ),
      loadV2Stats(),
    ])
    const session = [...rawSession]
    if (
      !nodeId &&
      session.length > 0 &&
      session[0].drill.category &&
      session[0].drill.category !== 'v2_fronting'
    ) {
      const classicIdx = session.findIndex(
        (q) => !q.drill.category || q.drill.category === 'v2_fronting',
      )
      if (classicIdx > 0) {
        const tmp = session[0]
        session[0] = session[classicIdx]
        session[classicIdx] = tmp
      }
    }
    setQuestions(session)
    setCurrentIndex(0)
    setSelectedTokenIds([])
    setGradeResult(null)
    setOutcomes([])
    setSessionDone(false)
    setEarnedXp(0)
    setSavedStats(prevStats)
  }, [nodeId])

  useEffect(() => {
    void startNewRound()
    return () => {
      audioService.stop()
    }
  }, [startNewRound])

  const currentQuestion = questions[currentIndex] ?? null

  const tokenById = useMemo(() => {
    const map = new Map<string, V2TileToken>()
    if (!currentQuestion) return map
    for (const tok of currentQuestion.bankTokens) {
      map.set(tok.id, tok)
    }
    return map
  }, [currentQuestion])

  const selectedSet = useMemo(() => new Set(selectedTokenIds), [selectedTokenIds])
  const selectedTokens = useMemo(
    () =>
      selectedTokenIds
        .map((id) => tokenById.get(id))
        .filter((tok): tok is V2TileToken => Boolean(tok)),
    [selectedTokenIds, tokenById],
  )

  const handleToggleToken = (tok: V2TileToken) => {
    if (gradeResult) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    playTileTap(tok.text, selectedSet.has(tok.id))
    setSelectedTokenIds((prev) =>
      prev.includes(tok.id)
        ? prev.filter((id) => id !== tok.id)
        : [...prev, tok.id],
    )
  }

  const handleCheck = () => {
    if (!currentQuestion || gradeResult || selectedTokens.length === 0) return
    const result = gradeV2Assembly(
      currentQuestion.drill,
      selectedTokens.map((t) => t.text),
    )
    setGradeResult(result)
    setOutcomes((prev) => [...prev, result.correct])

    if (result.correct) {
      sfxService.playCorrectChime()
      if (hapticsEnabled) void triggerCorrectHaptic()
    } else {
      sfxService.playWrongThud()
      if (hapticsEnabled) void triggerWrongHaptic()
    }

    // Play the full target inverted Swedish sentence MP3 offline
    void audioService.playWord(
      currentQuestion.drill.targetSv,
      currentQuestion.drill.audioFile,
      { speed: 'normal' },
    )
  }

  const handleContinue = () => {
    if (!gradeResult) return
    audioService.stop()
    setGradeResult(null)
    setSelectedTokenIds([])

    if (currentIndex + 1 >= questions.length) {
      setSessionDone(true)
      return
    }
    setCurrentIndex((idx) => idx + 1)
  }

  const correctCount = useMemo(
    () => outcomes.filter(Boolean).length,
    [outcomes],
  )
  const accuracyPercent =
    outcomes.length > 0 ? Math.round((correctCount / outcomes.length) * 100) : 100

  useEffect(() => {
    if (!sessionDone || completionSavedRef.current) return
    completionSavedRef.current = true

    sfxService.playLessonCompleteFanfare()
    if (hapticsEnabled) void triggerLessonCompleteHaptic()

    if (isPreview) {
      setEarnedXp(0)
      return
    }

    const xp = computeV2RoundXp(correctCount, outcomes.length)
    setEarnedXp(xp)

    if (outcomes.length === 0) return

    setSaving(true)
    void (async () => {
      try {
        const res = await completeV2Round({
          correctCount,
          attemptsCount: outcomes.length,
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
  }, [correctCount, hapticsEnabled, isPreview, nodeId, outcomes.length, sessionDone])

  const handleRequestExit = () => {
    audioService.stop()
    if (
      sessionDone ||
      questions.length === 0 ||
      (currentIndex === 0 && outcomes.length === 0 && selectedTokenIds.length === 0)
    ) {
      navigate(returnTo)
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
    screen: 'v2_trainer',
    nodeId: nodeId ?? undefined,
    taskText: currentQuestion
      ? `[${currentQuestion.drill.id}] ${currentQuestion.drill.neutralSv} → ${currentQuestion.drill.targetSv}`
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
              aria-label={t('review.v2Trainer.exit')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1 space-y-1">
              <ProgressBar
                value={outcomes.length}
                max={Math.max(1, questions.length)}
                tone="gold"
                heightClass="h-3.5"
                label={t('review.v2Trainer.progressLabel')}
              />
              <div className="flex items-center justify-between text-[11px] font-extrabold text-[#777777] uppercase dark:text-[#AFAFAF]">
                <span className="text-[#9A6E00] dark:text-duo-gold">
                  {t('review.v2Trainer.title')}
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

        {!sessionDone && currentQuestion && (
          <>
            <main className="flex-1 overflow-x-hidden pb-64">
              <motion.div
                key={currentQuestion.id}
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="space-y-4"
              >
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-duo-gold/15 px-3 py-1 text-xs font-extrabold text-[#9A6E00] uppercase dark:text-duo-gold">
                    <span>
                      {currentQuestion.drill.category === 'biff'
                        ? t('review.v2Trainer.badgeBiff')
                        : currentQuestion.drill.category === 'indirect_question'
                          ? t('review.v2Trainer.badgeIndirect')
                          : currentQuestion.drill.category === 'reflexive'
                            ? t('review.v2Trainer.badgeReflexive')
                            : t('review.v2Trainer.badge')}
                    </span>
                  </span>
                  <h1 className="pt-1 text-xl font-extrabold text-[#3C3C3C] dark:text-white">
                    {t('review.v2Trainer.prompt')}
                  </h1>
                </div>

                {/* Neutral SVO -> Fronted Starter Card */}
                <DuoCard elevated className="space-y-2.5 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                    <span>{t('review.v2Trainer.neutralLabel')}</span>
                    <span className="text-right">{translate(currentQuestion.drill).text}</span>
                  </div>
                  <p
                    lang="sv"
                    className="text-base font-extrabold text-[#3C3C3C] dark:text-white"
                  >
                    {currentQuestion.drill.neutralSv}
                  </p>
                  <div className="flex items-center gap-2 rounded-xl border border-duo-gold/40 bg-duo-gold/10 px-3 py-2">
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#9A6E00] dark:text-duo-gold"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                      {t('review.v2Trainer.startWith')}
                    </span>
                    <span
                      lang="sv"
                      className="text-sm font-extrabold text-[#9A6E00] dark:text-duo-gold"
                    >
                      {currentQuestion.drill.frontedStarter}
                    </span>
                  </div>
                </DuoCard>

                {/* Animated Tile Assembly Area */}
                <LayoutGroup id={`v2-${currentQuestion.id}`}>
                  <motion.div
                    animate={
                      gradeResult && !gradeResult.correct
                        ? { x: [0, -6, 6, -4, 4, 0] }
                        : { x: 0 }
                    }
                    transition={{ duration: 0.32 }}
                    className={cn(
                      'min-h-[104px] rounded-2xl border-2 border-dashed p-3 transition-colors',
                      gradeResult?.correct === true
                        ? 'border-duo-green bg-duo-green/10'
                        : gradeResult?.correct === false
                          ? 'border-duo-red bg-duo-red/10'
                          : 'border-border-light bg-card-light/60 dark:border-border-dark dark:bg-card-dark/60',
                    )}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                        {t('lesson.tiles.answerTrayLabel')}
                      </span>
                      {selectedTokens.length > 0 && !gradeResult && (
                        <button
                          type="button"
                          onClick={() => setSelectedTokenIds([])}
                          className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-extrabold text-duo-blue uppercase"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('lesson.tiles.clearTray')}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {selectedTokens.map((tok) => (
                        <motion.button
                          key={tok.id}
                          layoutId={`v2-tile-${currentQuestion.id}-${tok.id}`}
                          transition={TILE_SPRING}
                          type="button"
                          disabled={Boolean(gradeResult)}
                          onClick={() => handleToggleToken(tok)}
                          aria-label={t('lesson.tiles.removeToken', {
                            token: tok.text,
                          })}
                          lang="sv"
                          className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-b-4 border-duo-blue bg-canvas-light px-3.5 py-2 text-sm font-extrabold text-[#3C3C3C] select-none active:translate-y-[2px] dark:bg-canvas-dark dark:text-white"
                        >
                          {tok.text}
                        </motion.button>
                      ))}
                    </div>
                  </motion.div>

                  {/* Word Bank */}
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {currentQuestion.bankTokens.map((tok) => {
                      const isUsed = selectedSet.has(tok.id)
                      if (isUsed) {
                        return (
                          <span
                            key={tok.id}
                            aria-hidden="true"
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-b-4 border-border-light bg-border-light/60 px-3.5 py-2 text-sm font-extrabold text-transparent select-none dark:border-border-dark dark:bg-border-dark/60"
                          >
                            {tok.text}
                          </span>
                        )
                      }
                      return (
                        <motion.button
                          key={tok.id}
                          layoutId={`v2-tile-${currentQuestion.id}-${tok.id}`}
                          transition={TILE_SPRING}
                          type="button"
                          disabled={Boolean(gradeResult)}
                          onClick={() => handleToggleToken(tok)}
                          aria-label={t('lesson.tiles.addToken', {
                            token: tok.text,
                          })}
                          lang="sv"
                          className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-b-4 border-border-light bg-card-light px-3.5 py-2 text-sm font-extrabold text-[#3C3C3C] select-none active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark dark:text-white"
                        >
                          {tok.text}
                        </motion.button>
                      )
                    })}
                  </div>
                </LayoutGroup>
              </motion.div>
            </main>

            {/* Bottom Check Button or V2 Slot Explanation Drawer */}
            <div
              className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-border-light bg-canvas-light/95 backdrop-blur-sm dark:border-border-dark dark:bg-canvas-dark/95"
              style={{
                paddingBottom: 'max(16px, var(--safe-bottom))',
                paddingLeft: 'max(16px, var(--safe-left))',
                paddingRight: 'max(16px, var(--safe-right))',
              }}
            >
              <div className="mx-auto w-full max-w-md pt-3">
                <AnimatePresence mode="wait">
                  {!gradeResult ? (
                    <DuoButton
                      key="v2-check"
                      variant="green"
                      size="lg"
                      fullWidth
                      disabled={selectedTokens.length === 0}
                      onClick={handleCheck}
                    >
                      {t('lesson.check')}
                    </DuoButton>
                  ) : (
                    <motion.div
                      key="v2-feedback"
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: 20, opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      role="status"
                      aria-live="polite"
                      data-testid="v2-feedback-banner"
                      className={cn(
                        'space-y-3 rounded-2xl border-2 p-3.5',
                        gradeResult.correct
                          ? 'border-duo-green bg-[#E6FAD4] text-[#285C00] dark:bg-[#163010] dark:text-[#C5F79D]'
                          : 'border-duo-red bg-[#FFE3E3] text-[#8F1111] dark:bg-[#3A1618] dark:text-[#FFB3B3]',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          {gradeResult.correct ? (
                            <CheckCircle2
                              className="mt-0.5 h-5 w-5 shrink-0 text-duo-green"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              className="mt-0.5 h-5 w-5 shrink-0 text-duo-red"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold">
                              {gradeResult.correct
                                ? t('lesson.feedbackCorrectTitle')
                                : t('lesson.feedbackWrongTitle')}
                            </p>
                            <p lang="sv" className="text-sm font-extrabold">
                              {currentQuestion.drill.targetSv}
                            </p>
                            {gradeResult.isV2InversionMistake && (
                              <p className="mt-0.5 text-xs font-bold opacity-90">
                                {t('review.v2Trainer.inversionTip')}
                              </p>
                            )}
                            {gradeResult.isBiffMistake && (
                              <p className="mt-0.5 text-xs font-bold opacity-90">
                                {t('review.v2Trainer.biffTip')}
                              </p>
                            )}
                            {gradeResult.isIndirectOrderMistake && (
                              <p className="mt-0.5 text-xs font-bold opacity-90">
                                {t('review.v2Trainer.indirectTip')}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            void audioService.playWord(
                              currentQuestion.drill.targetSv,
                              currentQuestion.drill.audioFile,
                              { speed: 'normal' },
                            )
                          }}
                          aria-label={t('review.v2Trainer.replaySentence')}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-current/25 bg-white/70 text-[#3C3C3C] dark:bg-black/30 dark:text-white"
                        >
                          <Volume2 className="h-5 w-5" aria-hidden="true" />
                        </button>
                      </div>

                      {/* Color-coded V2 / BIFF / Indirect Slot Diagram */}
                      {(() => {
                        const category =
                          currentQuestion.drill.category ?? 'v2_fronting'
                        const slots = currentQuestion.drill.slots

                        if (category === 'biff') {
                          const { adv, tail } = splitBiffRest(slots.rest)
                          const advVerbText = adv
                            ? `${adv} ${slots.slot2Verb}`
                            : slots.slot2Verb
                          return (
                            <div
                              data-testid="v2-slot-diagram"
                              className="grid grid-cols-4 gap-1.5 text-center"
                            >
                              <div className="rounded-lg border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-1.5">
                                <p className="text-[10px] font-extrabold text-duo-blue uppercase">
                                  {t('review.v2Trainer.slotStarterLabel')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {slots.slot1}
                                </p>
                              </div>
                              <div className="rounded-lg border border-duo-purple/40 bg-duo-purple/15 px-1.5 py-1.5">
                                <p className="text-[10px] font-extrabold text-duo-purple uppercase">
                                  {t('review.v2Trainer.slotSubjectFirstLabel')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {slots.slot3Subject}
                                </p>
                              </div>
                              <div className="rounded-lg border-2 border-duo-gold bg-duo-gold/20 px-1.5 py-1.5">
                                <p className="text-[10px] font-extrabold text-[#9A6E00] uppercase dark:text-duo-gold">
                                  {t('review.v2Trainer.slotAdvVerbLabel')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {advVerbText}
                                </p>
                              </div>
                              <div className="rounded-lg border border-border-light bg-white/60 px-1.5 py-1.5 dark:border-border-dark dark:bg-black/20">
                                <p className="text-[10px] font-extrabold text-[#777777] uppercase dark:text-[#AFAFAF]">
                                  {t('review.v2Trainer.slot4Label')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {tail || '—'}
                                </p>
                              </div>
                            </div>
                          )
                        }

                        if (category === 'indirect_question') {
                          return (
                            <div
                              data-testid="v2-slot-diagram"
                              className="grid grid-cols-4 gap-1.5 text-center"
                            >
                              <div className="rounded-lg border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-1.5">
                                <p className="text-[10px] font-extrabold text-duo-blue uppercase">
                                  {t('review.v2Trainer.slotStarterLabel')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {slots.slot1}
                                </p>
                              </div>
                              <div className="rounded-lg border border-duo-purple/40 bg-duo-purple/15 px-1.5 py-1.5">
                                <p className="text-[10px] font-extrabold text-duo-purple uppercase">
                                  {t('review.v2Trainer.slotSubjectFirstLabel')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {slots.slot3Subject}
                                </p>
                              </div>
                              <div className="rounded-lg border-2 border-duo-gold bg-duo-gold/20 px-1.5 py-1.5">
                                <p className="text-[10px] font-extrabold text-[#9A6E00] uppercase dark:text-duo-gold">
                                  {t('review.v2Trainer.slotVerbAfterSubjectLabel')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {slots.slot2Verb}
                                </p>
                              </div>
                              <div className="rounded-lg border border-border-light bg-white/60 px-1.5 py-1.5 dark:border-border-dark dark:bg-black/20">
                                <p className="text-[10px] font-extrabold text-[#777777] uppercase dark:text-[#AFAFAF]">
                                  {t('review.v2Trainer.slot4Label')}
                                </p>
                                <p
                                  lang="sv"
                                  className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {slots.rest}
                                </p>
                              </div>
                            </div>
                          )
                        }

                        return (
                          <div
                            data-testid="v2-slot-diagram"
                            className="grid grid-cols-4 gap-1.5 text-center"
                          >
                            <div className="rounded-lg border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-1.5">
                              <p className="text-[10px] font-extrabold text-duo-blue uppercase">
                                {t('review.v2Trainer.slot1Label')}
                              </p>
                              <p
                                lang="sv"
                                className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                              >
                                {slots.slot1}
                              </p>
                            </div>
                            <div className="rounded-lg border-2 border-duo-gold bg-duo-gold/20 px-1.5 py-1.5">
                              <p className="text-[10px] font-extrabold text-[#9A6E00] uppercase dark:text-duo-gold">
                                {t('review.v2Trainer.slot2Label')}
                              </p>
                              <p
                                lang="sv"
                                className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                              >
                                {slots.slot2Verb}
                              </p>
                            </div>
                            <div className="rounded-lg border border-duo-purple/40 bg-duo-purple/15 px-1.5 py-1.5">
                              <p className="text-[10px] font-extrabold text-duo-purple uppercase">
                                {t('review.v2Trainer.slot3Label')}
                              </p>
                              <p
                                lang="sv"
                                className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                              >
                                {slots.slot3Subject}
                              </p>
                            </div>
                            <div className="rounded-lg border border-border-light bg-white/60 px-1.5 py-1.5 dark:border-border-dark dark:bg-black/20">
                              <p className="text-[10px] font-extrabold text-[#777777] uppercase dark:text-[#AFAFAF]">
                                {t('review.v2Trainer.slot4Label')}
                              </p>
                              <p
                                lang="sv"
                                className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                              >
                                {slots.rest}
                              </p>
                            </div>
                          </div>
                        )
                      })()}

                      <DuoButton
                        variant={gradeResult.correct ? 'green' : 'red'}
                        size="lg"
                        fullWidth
                        onClick={handleContinue}
                      >
                        {gradeResult.correct
                          ? t('lesson.continue')
                          : t('lesson.gotIt')}
                      </DuoButton>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </>
        )}

        {/* Completion Summary */}
        {sessionDone && (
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
                  className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-3xl bg-duo-gold/20 text-duo-gold"
                >
                  <Award className="h-11 w-11" aria-hidden="true" />
                </motion.div>
                <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
                  {isPreview
                    ? t('lesson.complete.titlePreview')
                    : t('review.v2Trainer.summaryTitle')}
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {isPreview
                    ? t('lesson.complete.subtitlePreview')
                    : t('review.v2Trainer.summarySubtitle')}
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
                    {t('review.v2Trainer.summaryXp')}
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
                    {t('review.v2Trainer.summaryAccuracy')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="p-3 text-center">
                  <Sparkles
                    className="mx-auto mb-1 h-5 w-5 text-duo-gold"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-[#9A6E00] dark:text-duo-gold">
                    {correctCount}/{outcomes.length}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('review.v2Trainer.summaryCorrect')}
                  </p>
                </DuoCard>
              </div>

              {savedStats && savedStats.totalRounds > 0 && (
                <DuoCard className="text-center text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                  {t('review.v2Trainer.bestAccuracyLine', {
                    accuracy: savedStats.bestAccuracy,
                    rounds: savedStats.totalRounds,
                  })}
                </DuoCard>
              )}
            </div>

            <div className="space-y-2.5 pt-6">
              <DuoButton
                variant="gold"
                size="lg"
                fullWidth
                disabled={saving}
                onClick={() => void startNewRound()}
              >
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                <span>{t('review.v2Trainer.practiceAgain')}</span>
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
                  : t('review.v2Trainer.done')}
              </DuoButton>
            </div>
          </div>
        )}
      </div>

      {/* Exit Confirmation Dialog */}
      <dialog
        ref={exitDialogRef}
        aria-labelledby="v2-exit-title"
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
          id="v2-exit-title"
          className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
        >
          {t('review.v2Trainer.exitConfirmTitle')}
        </h1>
        <p className="mt-1.5 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('review.v2Trainer.exitConfirmBody')}
        </p>
        <div className="mt-5 space-y-2.5">
          <DuoButton
            variant="blue"
            fullWidth
            autoFocus
            onClick={() => setExitConfirmOpen(false)}
          >
            {t('review.v2Trainer.exitKeepGoing')}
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
            {t('review.v2Trainer.exitQuit')}
          </DuoButton>
        </div>
      </dialog>
    </div>
  )
}
