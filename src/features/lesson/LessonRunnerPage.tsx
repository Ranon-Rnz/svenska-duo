import {
  AlertTriangle,
  Award,
  CheckCircle2,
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
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { sfxService } from '../../core/audio/sfxService'
import {
  createLessonQueueState,
  generateLessonSession,
  getNextLessonStep,
  getNodeTotalSteps,
  gradeTileAssembly,
  gradeTypedAnswer,
  recordQueueOutcome,
  startMistakesRetryPass,
  type ExerciseItem,
  type ExerciseMode,
  type LessonQueueState,
  type LessonStepNumber,
} from '../../core/exercises/exerciseEngine'
import {
  buildWeakDrillLexemes,
  completeLessonSession,
  getUnlockedReviewPool,
  recordExerciseResult,
} from '../../core/fsrs'
import {
  triggerLessonCompleteHaptic,
  triggerLightHaptic,
  triggerWrongHaptic,
} from '../../core/haptics/hapticsService'
import type { LessonNodeSpec, Lexeme, SoundItem } from '../../core/types/domain'
import { SOUND_ITEMS_BY_ID } from '../../data/curriculum/curriculumRegistry'
import { V2_DRILLS } from '../../core/v2/v2Service'
import { db } from '../../data/db'
import { seedCurriculumIfNeeded } from '../../data/seed/seedData'
import { useAppStore } from '../../data/stores/useAppStore'
import type { FeedbackContext } from '../../data/feedback/feedbackService'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { useContentTranslation } from '../../ui/hooks/useContentTranslation'
import { cn } from '../../ui/utils/cn'
import { FeedbackFlagButton } from '../feedback/FeedbackFlagButton'
import { IntroExerciseCard } from './components/IntroExerciseCard'
import { ListeningExercise } from './components/ListeningExercise'
import { MatchPairsExercise } from './components/MatchPairsExercise'
import { MultipleChoiceExercise } from './components/MultipleChoiceExercise'
import { SoundChoiceExercise } from './components/SoundChoiceExercise'
import { TileAssemblyExercise } from './components/TileAssemblyExercise'
import { TypeAnswerExercise } from './components/TypeAnswerExercise'

export interface LessonRunnerPageProps {
  mode: 'lesson' | 'weak-drill'
}

interface FeedbackState {
  correct: boolean
  title: string
  correctAnswerDisplay: string
  audioTextSv?: string
  audioFile?: string
  accentTip?: string
  literalNote?: string
}

export function LessonRunnerPage({ mode }: LessonRunnerPageProps) {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const navigate = useNavigate()
  const { nodeId } = useParams<{ nodeId: string }>()
  const [searchParams] = useSearchParams()
  const isPreview = mode === 'lesson' && searchParams.get('preview') === '1'
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  const backRoute = mode === 'weak-drill' ? '/review' : '/'

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<'not_found' | 'empty' | null>(null)
  const [nodeSpec, setNodeSpec] = useState<LessonNodeSpec | null>(null)
  const [activeLessonStep, setActiveLessonStep] = useState<LessonStepNumber>(1)
  const [exerciseMode, setExerciseMode] = useState<ExerciseMode>(
    mode === 'weak-drill' ? 'weak_drill' : 'lesson',
  )
  const [lexemeById, setLexemeById] = useState<Map<string, Lexeme>>(() => new Map())
  const [queueState, setQueueState] = useState<LessonQueueState>(() =>
    createLessonQueueState([]),
  )

  // Per-item input state
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null)
  const [selectedTokenIds, setSelectedTokenIds] = useState<string[]>([])
  const [typedValue, setTypedValue] = useState('')
  const [matchPairsCompleted, setMatchPairsCompleted] = useState(false)
  const [feedback, setFeedback] = useState<FeedbackState | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Session stats
  const [mainGradedCount, setMainGradedCount] = useState(0)
  const [mainCorrectCount, setMainCorrectCount] = useState(0)
  const [streakInLesson, setStreakInLesson] = useState(0)
  const [earnedXp, setEarnedXp] = useState(0)
  const [savingCompletion, setSavingCompletion] = useState(false)

  // Exit confirmation dialog
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const exitDialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)

  useBackButtonHandler(() => {
    if (exitConfirmOpen) {
      setExitConfirmOpen(false)
      return true
    }
    const hasProgress =
      queueState.phase === 'mistakes_intro' ||
      queueState.phase === 'mistakes_retry' ||
      queueState.mainIndex > 0 ||
      mainGradedCount > 0
    if (queueState.phase === 'complete' || loadError || !hasProgress) {
      audioService.stop()
      navigate(backRoute)
      return true
    }
    audioService.stop()
    setExitConfirmOpen(true)
    return true
  }, true)

  // Anti-double-penalty refs for Match Pairs & completion persistence
  const penalizedMatchLexemesRef = useRef<Set<string>>(new Set())
  const pendingMatchPenaltiesRef = useRef<Promise<unknown>[]>([])
  const matchPairHadMistakeRef = useRef(false)
  const matchCompletedRef = useRef(false)
  const missedLexemesInSessionRef = useRef<Set<string>>(new Set())
  const completionSavedRef = useRef(false)

  useEffect(() => {
    let cancelled = false

    const initSession = async () => {
      setLoading(true)
      setLoadError(null)
      completionSavedRef.current = false
      missedLexemesInSessionRef.current = new Set()
      await seedCurriculumIfNeeded()

      const allLexemes = await db.lexemes.orderBy('frequencyRank').toArray()
      const lexMap = new Map(allLexemes.map((l) => [l.id, l]))

      if (mode === 'weak-drill') {
        const { lexemes: drillLexemes, cardMap } = await buildWeakDrillLexemes(12)
        if (cancelled) return
        if (drillLexemes.length === 0) {
          setLexemeById(lexMap)
          setLoadError('empty')
          setLoading(false)
          return
        }
        const items = generateLessonSession({
          mode: 'weak_drill',
          targetLexemes: drillLexemes,
          allLexemes,
          cardMap,
          seed: `weak-drill-${Date.now()}`,
          targetCount: 10,
          language: useAppStore.getState().language,
        })
        setExerciseMode('weak_drill')
        setNodeSpec(null)
        setLexemeById(lexMap)
        setQueueState(createLessonQueueState(items))
        setLoading(false)
        return
      }

      if (!nodeId) {
        if (!cancelled) {
          setLoadError('not_found')
          setLoading(false)
        }
        return
      }

      const [node, allCards, reviewPool, nodeProgress] = await Promise.all([
        db.lessonNodes.get(nodeId),
        db.fsrsCards.toArray(),
        getUnlockedReviewPool(nodeId),
        db.lessonProgress.get(nodeId),
      ])

      if (cancelled) return
      if (!node) {
        setLoadError('not_found')
        setLoading(false)
        return
      }

      const targetLexemes = node.lexemeIds
        .map((id) => lexMap.get(id))
        .filter((l): l is Lexeme => Boolean(l))

      if (targetLexemes.length === 0) {
        setLoadError('empty')
        setLoading(false)
        return
      }

      const cardMap = new Map(allCards.map((c) => [c.lexemeId, c]))
      const resolvedMode: ExerciseMode =
        node.kind === 'lesson' ? 'lesson' : 'unit_review'
      const stepNumber: LessonStepNumber = isPreview
        ? 1
        : getNextLessonStep(nodeProgress, node.kind)
      const items = generateLessonSession({
        mode: resolvedMode,
        targetLexemes,
        allLexemes,
        cardMap,
        reviewPoolLexemes: reviewPool,
        seed: `${node.id}-s${stepNumber}-${Date.now()}`,
        targetCount: resolvedMode === 'lesson' ? 11 : 10,
        lessonStep: stepNumber,
        soundItems: (node.soundIds ?? [])
          .map((id) => SOUND_ITEMS_BY_ID.get(id))
          .filter((item): item is SoundItem => Boolean(item)),
        v2Drills: V2_DRILLS,
        language: useAppStore.getState().language,
      })

      setExerciseMode(resolvedMode)
      setNodeSpec(node)
      setActiveLessonStep(stepNumber)
      setLexemeById(lexMap)
      setQueueState(createLessonQueueState(items))
      setLoading(false)
    }

    void initSession()
    return () => {
      cancelled = true
      audioService.stop()
    }
  }, [isPreview, mode, nodeId])

  useEffect(() => {
    const dialog = exitDialogRef.current
    if (!dialog) return
    if (exitConfirmOpen && !dialog.open) {
      dialog.showModal()
    } else if (!exitConfirmOpen && dialog.open) {
      dialog.close()
    }
  }, [exitConfirmOpen])

  const currentItem: ExerciseItem | null = useMemo(() => {
    if (queueState.phase === 'main') {
      return queueState.mainItems[queueState.mainIndex] ?? null
    }
    if (queueState.phase === 'mistakes_retry') {
      return queueState.retryQueue[queueState.retryIndex] ?? null
    }
    return null
  }, [queueState])

  // Reset per-exercise inputs whenever the active exercise pointer changes
  useEffect(() => {
    setSelectedOptionId(null)
    setSelectedTokenIds([])
    setTypedValue('')
    setMatchPairsCompleted(false)
    setFeedback(null)
    penalizedMatchLexemesRef.current = new Set()
    pendingMatchPenaltiesRef.current = []
    matchPairHadMistakeRef.current = false
    matchCompletedRef.current = false
  }, [
    queueState.phase,
    queueState.mainIndex,
    queueState.retryIndex,
    currentItem?.id,
  ])

  // Persist completion once when entering 'complete' phase
  useEffect(() => {
    if (queueState.phase !== 'complete' || loading || loadError) return
    if (completionSavedRef.current) return
    completionSavedRef.current = true

    const accuracy =
      mainGradedCount > 0 ? Math.round((mainCorrectCount / mainGradedCount) * 100) : 100
    const baseXp = nodeSpec?.xpReward ?? 15
    const bonusXp = accuracy >= 85 ? 5 : 0
    const totalXp = isPreview ? 0 : baseXp + bonusXp
    setEarnedXp(totalXp)

    sfxService.playLessonCompleteFanfare()
    if (hapticsEnabled) void triggerLessonCompleteHaptic()

    setSavingCompletion(true)
    void completeLessonSession({
      mode: exerciseMode,
      nodeId: nodeSpec?.id,
      xpEarned: totalXp,
      totalSteps: queueState.mainItems.length,
      preview: isPreview,
    }).finally(() => {
      setSavingCompletion(false)
    })
  }, [
    exerciseMode,
    hapticsEnabled,
    isPreview,
    loadError,
    loading,
    mainCorrectCount,
    mainGradedCount,
    nodeSpec?.id,
    nodeSpec?.xpReward,
    queueState.mainItems.length,
    queueState.phase,
  ])

  const practicedLexemes = useMemo(() => {
    const ids = new Set<string>()
    for (const item of queueState.mainItems) {
      if (item.lexemeId) ids.add(item.lexemeId)
      if (item.kind === 'match_pairs') {
        for (const p of item.pairs) {
          ids.add(p.lexemeId)
        }
      }
    }
    const list: Lexeme[] = []
    for (const id of ids) {
      const lex = lexemeById.get(id)
      if (lex) list.push(lex)
    }
    return list
  }, [lexemeById, queueState.mainItems])

  const resultSource: 'lesson' | 'weak_drill' =
    exerciseMode === 'weak_drill' ? 'weak_drill' : 'lesson'

  const toggleToken = useCallback((tokenId: string) => {
    setSelectedTokenIds((prev) =>
      prev.includes(tokenId) ? prev.filter((id) => id !== tokenId) : [...prev, tokenId],
    )
  }, [])

  const clearTokens = useCallback(() => {
    audioService.stop()
    sfxService.playRemoveClick()
    setSelectedTokenIds([])
  }, [])

  const canCheck = useMemo(() => {
    if (!currentItem || feedback || submitting) return false
    switch (currentItem.kind) {
      case 'intro':
        return true
      case 'multiple_choice':
      case 'sound_choice':
        return selectedOptionId !== null
      case 'tile_assembly':
        return selectedTokenIds.length > 0
      case 'listening':
        return currentItem.variant === 'tile_assembly'
          ? selectedTokenIds.length > 0
          : selectedOptionId !== null
      case 'match_pairs':
        return matchPairsCompleted
      case 'type_answer':
        return typedValue.trim().length > 0
    }
  }, [
    currentItem,
    feedback,
    matchPairsCompleted,
    selectedOptionId,
    selectedTokenIds.length,
    submitting,
    typedValue,
  ])

  const handleIntroContinue = useCallback(() => {
    if (!currentItem || currentItem.kind !== 'intro' || submitting) return
    audioService.stop()
    sfxService.playTapClick()
    const { nextState } = recordQueueOutcome(queueState, currentItem, true)
    setQueueState(nextState)
  }, [currentItem, queueState, submitting])

  const handleCheck = useCallback(async () => {
    if (!currentItem || feedback || submitting) return
    if (currentItem.kind === 'intro') {
      handleIntroContinue()
      return
    }
    if (currentItem.kind === 'match_pairs') return

    setSubmitting(true)
    audioService.stop()

    let isCorrect = false
    let correctAnswerDisplay = currentItem.targetText
    let accentTip: string | undefined
    let literalNote: string | undefined

    if (currentItem.kind === 'multiple_choice') {
      isCorrect = selectedOptionId === currentItem.correctOptionId
      const correctOpt = currentItem.options.find(
        (o) => o.id === currentItem.correctOptionId,
      )
      correctAnswerDisplay = correctOpt?.text ?? currentItem.targetText
    } else if (currentItem.kind === 'sound_choice') {
      isCorrect = selectedOptionId === currentItem.correctOptionId
      const labelKey = currentItem.options.find(
        (o) => o.id === currentItem.correctOptionId,
      )?.labelKey
      if (labelKey) {
        correctAnswerDisplay = `${currentItem.targetText} — ${t(`lesson.sound.${labelKey}`)}`
      }
    } else if (currentItem.kind === 'tile_assembly') {
      const bankMap = new Map(currentItem.bankTokens.map((tok) => [tok.id, tok.text]))
      const chosenTexts = selectedTokenIds
        .map((id) => bankMap.get(id))
        .filter((txt): txt is string => Boolean(txt))
      isCorrect = gradeTileAssembly(chosenTexts, currentItem.correctTokens)
      correctAnswerDisplay = currentItem.targetSentence
    } else if (currentItem.kind === 'listening') {
      if (currentItem.variant === 'tile_assembly') {
        const bankMap = new Map(
          (currentItem.bankTokens ?? []).map((tok) => [tok.id, tok.text]),
        )
        const chosenTexts = selectedTokenIds
          .map((id) => bankMap.get(id))
          .filter((txt): txt is string => Boolean(txt))
        isCorrect = gradeTileAssembly(chosenTexts, currentItem.correctTokens ?? [])
        correctAnswerDisplay = currentItem.audioTextSv
      } else {
        isCorrect = selectedOptionId === currentItem.correctOptionId
        correctAnswerDisplay = currentItem.audioTextSv
      }
    } else if (currentItem.kind === 'type_answer') {
      const graded = gradeTypedAnswer(typedValue, currentItem.acceptedAnswers)
      isCorrect = graded.correct
      correctAnswerDisplay = currentItem.primaryAnswer
      if (graded.matchQuality === 'typo' && graded.typoTip) {
        accentTip = t('lesson.typoTip', { answer: graded.typoTip })
      } else if (
        (graded.matchQuality === 'accent_tip' || graded.usedAccentFallback) &&
        graded.accentTip
      ) {
        accentTip = t('lesson.accentTip', { answer: graded.accentTip })
      }
      literalNote = currentItem.literalNote
    }

    try {
      if (queueState.phase === 'main') {
        setMainGradedCount((n) => n + 1)
        if (isCorrect) {
          setMainCorrectCount((n) => n + 1)
        } else if (currentItem.lexemeId) {
          missedLexemesInSessionRef.current.add(currentItem.lexemeId)
        }
        if (
          isPreview ||
          !currentItem.lexemeId ||
          (isCorrect && missedLexemesInSessionRef.current.has(currentItem.lexemeId))
        ) {
          // Preview Mode, letters / sounds and same-session recovery skip FSRS mutation
        } else {
          await recordExerciseResult(currentItem.lexemeId, {
            correct: isCorrect,
            hintsUsed: false,
            source: resultSource,
          })
        }
      }

      if (isCorrect) {
        setStreakInLesson((s) => s + 1)
        sfxService.playCorrectChime()
        if (hapticsEnabled) void triggerLightHaptic()
      } else {
        setStreakInLesson(0)
        sfxService.playWrongThud()
        if (hapticsEnabled) void triggerWrongHaptic()
      }

      setFeedback({
        correct: isCorrect,
        title: isCorrect
          ? streakInLesson >= 2
            ? t('lesson.feedbackGreatTitle')
            : t('lesson.feedbackCorrectTitle')
          : t('lesson.feedbackWrongTitle'),
        correctAnswerDisplay,
        audioTextSv: currentItem.audioTextSv,
        audioFile: currentItem.audioFile,
        accentTip,
        literalNote,
      })
    } finally {
      setSubmitting(false)
    }
  }, [
    currentItem,
    feedback,
    handleIntroContinue,
    hapticsEnabled,
    isPreview,
    queueState.phase,
    resultSource,
    selectedOptionId,
    selectedTokenIds,
    streakInLesson,
    submitting,
    t,
    typedValue,
  ])

  const handleMatchPairMistake = useCallback(
    (lexemeId: string) => {
      matchPairHadMistakeRef.current = true
      setStreakInLesson(0)
      if (queueState.phase !== 'main' || isPreview) return
      missedLexemesInSessionRef.current.add(lexemeId)
      if (penalizedMatchLexemesRef.current.has(lexemeId)) return
      penalizedMatchLexemesRef.current.add(lexemeId)
      const promise = recordExerciseResult(lexemeId, {
        correct: false,
        hintsUsed: false,
        source: resultSource,
      })
      pendingMatchPenaltiesRef.current.push(promise)
    },
    [isPreview, queueState.phase, resultSource],
  )

  const handleMatchAllMatched = useCallback(async () => {
    if (
      !currentItem ||
      currentItem.kind !== 'match_pairs' ||
      feedback ||
      matchCompletedRef.current
    ) {
      return
    }
    matchCompletedRef.current = true
    setMatchPairsCompleted(true)
    setSubmitting(true)
    try {
      if (pendingMatchPenaltiesRef.current.length > 0) {
        await Promise.all(pendingMatchPenaltiesRef.current)
        pendingMatchPenaltiesRef.current = []
      }
      if (queueState.phase === 'main') {
        setMainGradedCount((n) => n + 1)
        if (!matchPairHadMistakeRef.current) {
          setMainCorrectCount((n) => n + 1)
        }
        if (!isPreview) {
          const uniquePairLexemes = [
            ...new Set(currentItem.pairs.map((p) => p.lexemeId)),
          ]
          for (const lexId of uniquePairLexemes) {
            if (
              penalizedMatchLexemesRef.current.has(lexId) ||
              missedLexemesInSessionRef.current.has(lexId)
            ) {
              continue
            }
            await recordExerciseResult(lexId, {
              correct: true,
              hintsUsed: false,
              source: resultSource,
            })
          }
        }
      }

      if (!matchPairHadMistakeRef.current) {
        setStreakInLesson((s) => s + 1)
      }
      sfxService.playCorrectChime()
      if (hapticsEnabled) void triggerLightHaptic()

      setFeedback({
        correct: true,
        title: t('lesson.feedbackCorrectTitle'),
        correctAnswerDisplay: '',
      })
    } finally {
      setSubmitting(false)
    }
  }, [
    currentItem,
    feedback,
    hapticsEnabled,
    isPreview,
    queueState.phase,
    resultSource,
    t,
  ])

  const handleContinue = useCallback(() => {
    if (!currentItem || !feedback) return
    audioService.stop()
    const { nextState } = recordQueueOutcome(queueState, currentItem, feedback.correct)
    setFeedback(null)
    setQueueState(nextState)
  }, [currentItem, feedback, queueState])

  // Keyboard Enter support (submit or advance drawer) when focus is not already on a button/form input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || exitConfirmOpen || e.defaultPrevented) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return
      }
      if (feedback) {
        e.preventDefault()
        handleContinue()
      } else if (currentItem?.kind === 'intro') {
        e.preventDefault()
        handleIntroContinue()
      } else if (canCheck) {
        e.preventDefault()
        void handleCheck()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    canCheck,
    currentItem?.kind,
    exitConfirmOpen,
    feedback,
    handleCheck,
    handleContinue,
    handleIntroContinue,
  ])

  const handleRequestExit = () => {
    audioService.stop()
    const hasProgress =
      queueState.phase === 'mistakes_intro' ||
      queueState.phase === 'mistakes_retry' ||
      queueState.mainIndex > 0 ||
      mainGradedCount > 0
    if (queueState.phase === 'complete' || loadError || !hasProgress) {
      navigate(backRoute)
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

  // Segmented progress metrics (kept strictly monotonic per phase)
  const isMistakesPhase = queueState.phase === 'mistakes_retry'
  const totalMain = Math.max(1, queueState.mainItems.length)
  const totalMistakes = Math.max(1, queueState.mistakesQueue.length)
  const completedSegments = isMistakesPhase
    ? Math.min(queueState.mistakesFixed, totalMistakes)
    : queueState.phase === 'main'
      ? queueState.mainIndex
      : totalMain
  const totalSegments = isMistakesPhase ? totalMistakes : totalMain

  const accuracyPercent =
    mainGradedCount > 0 ? Math.round((mainCorrectCount / mainGradedCount) * 100) : 100

  const feedbackContext: FeedbackContext = {
    screen: exerciseMode === 'weak_drill' ? 'weak_drill' : 'lesson',
    sectionId: nodeSpec?.unitId.split('-')[0],
    unitId: nodeSpec?.unitId,
    nodeId: nodeSpec?.id,
    lexemeId: currentItem?.lexemeId,
    taskText: currentItem
      ? `[${currentItem.kind}] ${currentItem.promptText} → ${currentItem.targetText}`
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
        {/* Top Bar (Hidden on Complete screen? Kept clean with Exit/Title or shown during active phases) */}
        {queueState.phase !== 'complete' && !loadError && (
          <header className="mb-5 flex items-center gap-3">
            <button
              type="button"
              onClick={handleRequestExit}
              aria-label={t('lesson.exitAria')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
            >
              <X className="h-6 w-6" aria-hidden="true" />
            </button>

            {/* Segmented Progress Bar */}
            <div className="min-w-0 flex-1 space-y-1">
              <div
                key={isMistakesPhase ? 'progress-mistakes' : 'progress-main'}
                role="progressbar"
                aria-label={t('lesson.progressLabel')}
                aria-valuemin={0}
                aria-valuemax={totalSegments}
                aria-valuenow={Math.min(completedSegments, totalSegments)}
                className="flex h-3.5 w-full gap-1"
              >
                {Array.from({ length: totalSegments }).map((_, idx) => {
                  const filled = idx < completedSegments
                  return (
                    <div
                      key={`${isMistakesPhase ? 'm' : 'n'}-${idx}`}
                      className="h-full flex-1 overflow-hidden rounded-full bg-border-light dark:bg-border-dark"
                    >
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-300 ease-out',
                          isMistakesPhase ? 'bg-duo-gold' : 'bg-duo-green',
                          filled ? 'w-full' : 'w-0',
                        )}
                      />
                    </div>
                  )
                })}
              </div>

              <div className="flex items-center justify-between gap-2">
                {isPreview ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-duo-purple/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-duo-purple uppercase">
                    {t('lesson.previewBadge')}
                  </span>
                ) : isMistakesPhase ? (
                  <span className="text-[11px] font-extrabold tracking-wide text-duo-gold uppercase">
                    {t('lesson.mistakesRetryBadge')}
                  </span>
                ) : exerciseMode === 'weak_drill' ? (
                  <span className="text-[11px] font-extrabold tracking-wide text-duo-blue uppercase">
                    {t('lesson.weakDrillBadge')}
                  </span>
                ) : nodeSpec?.kind === 'chest' ? (
                  <span className="text-[11px] font-extrabold tracking-wide text-duo-gold uppercase">
                    {t('lesson.unitChallengeBadge')}
                  </span>
                ) : (
                  <span className="truncate text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                    {nodeSpec?.title ?? ''}
                    {nodeSpec && getNodeTotalSteps(nodeSpec.kind) > 1
                      ? ` · ${activeLessonStep}/${getNodeTotalSteps(nodeSpec.kind)}`
                      : ''}
                  </span>
                )}

                {streakInLesson >= 2 && (
                  <motion.span
                    key={streakInLesson}
                    initial={{ scale: 0.78, opacity: 0.6 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-duo-gold/20 px-2 py-0.5 text-[11px] font-extrabold text-duo-gold"
                  >
                    <Flame className="h-3 w-3 fill-current" aria-hidden="true" />
                    {t('lesson.comboBadge', { count: streakInLesson })}
                  </motion.span>
                )}
              </div>
            </div>
            <FeedbackFlagButton context={feedbackContext} />
          </header>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex flex-1 items-center justify-center py-8">
            <DuoCard className="w-full py-10 text-center text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('lesson.loading')}
            </DuoCard>
          </div>
        )}

        {/* Error / Empty Fallback */}
        {!loading && loadError && (
          <div className="flex flex-1 flex-col items-center justify-center space-y-4 py-8">
            <DuoCard elevated className="w-full space-y-2 py-8 text-center">
              <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
                {loadError === 'not_found'
                  ? t('lesson.notFoundTitle')
                  : t('lesson.emptyDrillTitle')}
              </h1>
              <p className="text-sm text-[#777777] dark:text-[#AFAFAF]">
                {loadError === 'not_found'
                  ? t('lesson.notFoundBody')
                  : t('lesson.emptyDrillBody')}
              </p>
            </DuoCard>
            <DuoButton
              variant="blue"
              size="lg"
              fullWidth
              onClick={() => navigate(backRoute)}
            >
              {mode === 'weak-drill' ? t('lesson.backToReview') : t('lesson.backToPath')}
            </DuoButton>
          </div>
        )}

        {/* Mistakes Review Interstitial Banner */}
        {!loading && !loadError && queueState.phase === 'mistakes_intro' && (
          <div className="flex flex-1 flex-col justify-between pb-6 pt-4">
            <div className="flex flex-1 flex-col items-center justify-center space-y-4 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-duo-gold/20 text-duo-gold">
                <RotateCcw className="h-10 w-10" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-duo-gold/15 px-3 py-1 text-xs font-extrabold tracking-wide text-duo-gold uppercase">
                {t('lesson.mistakesIntro.badge')}
              </span>
              <h1 className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white">
                {t('lesson.mistakesIntro.title')}
              </h1>
              <p className="max-w-xs text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                {t('lesson.mistakesIntro.subtitle', {
                  count: queueState.mistakesQueue.length,
                })}
              </p>
            </div>

            <div style={{ paddingBottom: 'max(16px, var(--safe-bottom))' }}>
              <DuoButton
                variant="gold"
                size="lg"
                fullWidth
                onClick={() => {
                  sfxService.playTapClick()
                  setQueueState((prev) => startMistakesRetryPass(prev))
                }}
              >
                {t('lesson.mistakesIntro.cta')}
              </DuoButton>
            </div>
          </div>
        )}

        {/* Active Exercise Body */}
        {!loading &&
          !loadError &&
          (queueState.phase === 'main' || queueState.phase === 'mistakes_retry') &&
          currentItem && (
            <>
              <main className="flex-1 overflow-x-hidden pb-36">
                <motion.div
                  key={`${queueState.phase}-${currentItem.id}`}
                  initial={{ opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                >
                  {currentItem.kind === 'intro' && (
                    <IntroExerciseCard exercise={currentItem} />
                  )}

                  {currentItem.kind === 'multiple_choice' && (
                    <MultipleChoiceExercise
                      exercise={currentItem}
                      selectedOptionId={selectedOptionId}
                      locked={feedback !== null}
                      isCorrectResult={feedback ? feedback.correct : null}
                      onSelect={setSelectedOptionId}
                    />
                  )}

                  {currentItem.kind === 'sound_choice' && (
                    <SoundChoiceExercise
                      exercise={currentItem}
                      selectedOptionId={selectedOptionId}
                      locked={feedback !== null}
                      isCorrectResult={feedback ? feedback.correct : null}
                      onSelect={setSelectedOptionId}
                    />
                  )}

                  {currentItem.kind === 'tile_assembly' && (
                    <TileAssemblyExercise
                      exercise={currentItem}
                      selectedTokenIds={selectedTokenIds}
                      locked={feedback !== null}
                      isCorrectResult={feedback ? feedback.correct : null}
                      onToggleToken={toggleToken}
                      onClearTokens={clearTokens}
                    />
                  )}

                  {currentItem.kind === 'listening' && (
                    <ListeningExercise
                      exercise={currentItem}
                      selectedOptionId={selectedOptionId}
                      selectedTokenIds={selectedTokenIds}
                      locked={feedback !== null}
                      isCorrectResult={feedback ? feedback.correct : null}
                      onSelectOption={setSelectedOptionId}
                      onToggleToken={toggleToken}
                      onClearTokens={clearTokens}
                    />
                  )}

                  {currentItem.kind === 'match_pairs' && (
                    <MatchPairsExercise
                      exercise={currentItem}
                      locked={feedback !== null}
                      onPairMistake={handleMatchPairMistake}
                      onAllMatched={() => void handleMatchAllMatched()}
                    />
                  )}

                  {currentItem.kind === 'type_answer' && (
                    <TypeAnswerExercise
                      exercise={currentItem}
                      value={typedValue}
                      locked={feedback !== null}
                      isCorrectResult={feedback ? feedback.correct : null}
                      onChange={setTypedValue}
                      onSubmitOrContinue={() => {
                        if (feedback) {
                          handleContinue()
                        } else if (typedValue.trim().length > 0 && !submitting) {
                          void handleCheck()
                        }
                      }}
                    />
                  )}
                </motion.div>
              </main>

              {/* Sticky Bottom Tactile Action / Feedback Drawer */}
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
                    {!feedback ? (
                      <motion.div
                        key="action-bar"
                        initial={{ opacity: 0.7 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                      >
                        {currentItem.kind === 'intro' ? (
                          <DuoButton
                            variant="green"
                            size="lg"
                            fullWidth
                            onClick={handleIntroContinue}
                          >
                            {t('lesson.gotIt')}
                          </DuoButton>
                        ) : currentItem.kind === 'match_pairs' ? (
                          <DuoButton
                            variant="neutral"
                            size="lg"
                            fullWidth
                            disabled
                          >
                            {t('lesson.matchAllPrompt')}
                          </DuoButton>
                        ) : (
                          <DuoButton
                            variant="green"
                            size="lg"
                            fullWidth
                            disabled={!canCheck}
                            onClick={() => void handleCheck()}
                          >
                            {t('lesson.check')}
                          </DuoButton>
                        )}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="feedback-drawer"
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
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-2.5">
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
                            <div className="min-w-0 space-y-1">
                              <p className="text-base font-extrabold">{feedback.title}</p>
                              {!feedback.correct && feedback.correctAnswerDisplay && (
                                <p
                                  lang="sv"
                                  className="text-sm font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {feedback.correctAnswerDisplay}
                                </p>
                              )}
                              {feedback.accentTip && (
                                <p className="inline-flex items-center gap-1 rounded-lg bg-duo-gold/25 px-2 py-0.5 text-xs font-extrabold text-[#704E00] dark:text-duo-gold">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{feedback.accentTip}</span>
                                </p>
                              )}
                              {feedback.literalNote && (
                                <p className="text-xs font-bold opacity-85">
                                  {feedback.literalNote}
                                </p>
                              )}
                            </div>
                          </div>

                          {!feedback.correct && feedback.audioFile && feedback.audioTextSv && (
                            <button
                              type="button"
                              onClick={() => {
                                void audioService.playWord(
                                  feedback.audioTextSv as string,
                                  feedback.audioFile,
                                  { speed: 'normal' },
                                )
                              }}
                              aria-label={t('lesson.feedbackReplayAudio')}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 border-duo-red-lip bg-duo-red text-white active:translate-y-[2px]"
                            >
                              <Volume2 className="h-5 w-5" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <DuoButton
                          variant={feedback.correct ? 'green' : 'red'}
                          size="lg"
                          fullWidth
                          onClick={handleContinue}
                        >
                          {feedback.correct ? t('lesson.continue') : t('lesson.gotIt')}
                        </DuoButton>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </>
          )}

        {/* Lesson Complete Celebration Screen */}
        {!loading && !loadError && queueState.phase === 'complete' && (
          <div
            className="flex flex-1 flex-col justify-between py-6"
            style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          >
            <div className="space-y-5">
              <div className="relative text-center">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-6 flex justify-center"
                >
                  {[
                    { tx: '-56px', ty: '-54px', rot: '-120deg', bg: 'bg-duo-gold' },
                    { tx: '-28px', ty: '-68px', rot: '90deg', bg: 'bg-duo-green' },
                    { tx: '28px', ty: '-68px', rot: '-90deg', bg: 'bg-duo-blue' },
                    { tx: '56px', ty: '-54px', rot: '140deg', bg: 'bg-duo-purple' },
                    { tx: '-42px', ty: '-22px', rot: '70deg', bg: 'bg-duo-blue' },
                    { tx: '42px', ty: '-22px', rot: '-70deg', bg: 'bg-duo-gold' },
                  ].map((dot, idx) => (
                    <span
                      key={idx}
                      style={
                        {
                          '--tx': dot.tx,
                          '--ty': dot.ty,
                          '--rot': dot.rot,
                        } as React.CSSProperties
                      }
                      className={cn(
                        'animate-duo-confetti absolute h-2.5 w-2.5 rounded-sm',
                        dot.bg,
                      )}
                    />
                  ))}
                </div>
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
                    : exerciseMode === 'weak_drill'
                      ? t('lesson.complete.titleWeakDrill')
                      : nodeSpec?.kind === 'chest'
                        ? t('lesson.complete.titleUnitChallenge')
                        : t('lesson.complete.title')}
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {isPreview
                    ? t('lesson.complete.subtitlePreview')
                    : t('lesson.complete.subtitle')}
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
                    {t('lesson.complete.xpLabel')}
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
                    {t('lesson.complete.accuracyLabel')}
                  </p>
                </DuoCard>

                <DuoCard elevated className="p-3 text-center">
                  <Sparkles
                    className="mx-auto mb-1 h-5 w-5 text-duo-blue"
                    aria-hidden="true"
                  />
                  <p className="text-xl font-extrabold tabular-nums text-duo-blue">
                    {queueState.mistakesFixed}
                  </p>
                  <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('lesson.complete.mistakesFixedLabel')}
                  </p>
                </DuoCard>
              </div>

              {practicedLexemes.length > 0 && (
                <DuoCard className="space-y-2.5">
                  <h2 className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                    {t('lesson.complete.wordsPracticedTitle')}
                  </h2>
                  <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
                    {practicedLexemes.map((lex) => (
                      <li
                        key={lex.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border-light bg-canvas-light px-3 py-2 dark:border-border-dark dark:bg-canvas-dark"
                      >
                        <div className="min-w-0">
                          <p
                            lang="sv"
                            className="truncate text-sm font-extrabold text-[#3C3C3C] dark:text-white"
                          >
                            {lex.sv}
                          </p>
                          <p className="truncate text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                            {translate(lex).text}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void audioService.playWord(lex.sv, lex.audioFile, {
                              speed: 'normal',
                            })
                          }}
                          aria-label={t('lesson.complete.playWord', { word: lex.sv })}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 border-border-light bg-card-light text-duo-blue active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark"
                        >
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </DuoCard>
              )}
            </div>

            <div className="pt-5">
              <DuoButton
                variant="green"
                size="lg"
                fullWidth
                disabled={savingCompletion}
                onClick={() => navigate(backRoute)}
              >
                {t('lesson.complete.continueCta')}
              </DuoButton>
            </div>
          </div>
        )}
      </div>

      {/* Native Exit Confirmation Dialog */}
      <dialog
        ref={exitDialogRef}
        aria-labelledby="lesson-exit-title"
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
          id="lesson-exit-title"
          className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
        >
          {t('lesson.exitConfirmTitle')}
        </h1>
        <p className="mt-1.5 text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]">
          {t('lesson.exitConfirmBody')}
        </p>
        <div className="mt-5 space-y-2.5">
          <DuoButton
            variant="blue"
            fullWidth
            autoFocus
            onClick={() => setExitConfirmOpen(false)}
          >
            {t('lesson.exitKeepGoing')}
          </DuoButton>
          <DuoButton
            variant="red"
            fullWidth
            onClick={() => {
              setExitConfirmOpen(false)
              audioService.stop()
              navigate(backRoute)
            }}
          >
            {t('lesson.exitQuit')}
          </DuoButton>
        </div>
      </dialog>
    </div>
  )
}
