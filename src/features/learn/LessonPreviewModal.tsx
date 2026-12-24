import {
  ArrowLeftRight,
  Compass,
  Headphones,
  Keyboard,
  Layers,
  Play,
  Puzzle,
  Sparkles,
  Timer,
  Volume2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { getNodeTotalSteps } from '../../core/exercises/exerciseEngine'
import type { LessonNode, Lexeme } from '../../core/types/domain'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { useContentTranslation } from '../../ui/hooks/useContentTranslation'
import { cn } from '../../ui/utils/cn'

export interface LessonPreviewModalProps {
  node: LessonNode | null
  lexemes: Lexeme[]
  exploreMode?: boolean
  onClose: () => void
}

export function LessonPreviewModal({
  node,
  lexemes,
  exploreMode = false,
  onClose,
}: LessonPreviewModalProps) {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const [playingId, setPlayingId] = useState<string | null>(null)

  useBackButtonHandler(() => {
    audioService.stop()
    onClose()
    return true
  }, Boolean(node))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (node && !dialog.open) {
      dialog.showModal()
    } else if (!node && dialog.open) {
      dialog.close()
    }
  }, [node])

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  const handlePlay = async (lexeme: Lexeme) => {
    setPlayingId(lexeme.id)
    await audioService.playWord(lexeme.sv, lexeme.audioFile, { speed: 'normal' })
    window.setTimeout(() => {
      setPlayingId((prev) => (prev === lexeme.id ? null : prev))
    }, 600)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lesson-preview-title"
      closedby="any"
      onClose={() => {
        audioService.stop()
        onClose()
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutside(e)
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutside(e)) {
          onClose()
        }
        pressedOutsideRef.current = false
      }}
      className="m-auto max-h-[86dvh] w-[calc(100%-24px)] max-w-md overflow-y-auto rounded-3xl border-2 border-border-light bg-canvas-light p-5 text-[#3C3C3C] shadow-2xl dark:border-border-dark dark:bg-canvas-dark dark:text-white"
    >
      {node && (() => {
        const totalSteps = node.totalSteps ?? getNodeTotalSteps(node.kind)
        const stepsDone =
          node.status === 'completed'
            ? totalSteps
            : Math.min(totalSteps, node.stepsCompleted ?? 0)
        const currentStep = Math.min(totalSteps, stepsDone + 1)
        const isLockedPreview = exploreMode && node.status === 'locked'
        const practiceType = node.practiceType
        // A0 trains sounds and has no typing.
        const isSoundSection = node.id.startsWith('sec0-')

        const badgeLabel = isLockedPreview
          ? t('learn.lessonPreview.badgePreview')
          : practiceType === 'en_ett'
            ? t('learn.lessonPreview.badgeEnEtt')
            : practiceType === 'v2'
              ? t('learn.lessonPreview.badgeV2')
              : practiceType === 'flashcards'
                ? t('learn.lessonPreview.badgeFlashcards')
                : node.kind === 'chest'
                  ? t('learn.lessonPreview.badgeChest')
                  : node.kind === 'review'
                    ? t('learn.lessonPreview.badgeReview')
                    : t('learn.lessonPreview.badge')

        const badgeClass = isLockedPreview
          ? 'bg-duo-purple/15 text-duo-purple'
          : practiceType === 'en_ett'
            ? 'bg-duo-blue/15 text-duo-blue'
            : practiceType === 'v2'
              ? 'bg-duo-gold/20 text-[#9A6E00] dark:text-duo-gold'
              : practiceType === 'flashcards'
                ? 'bg-duo-purple/15 text-duo-purple'
                : 'bg-duo-green/15 text-duo-green'

        const descriptionText = isLockedPreview
          ? t('learn.lessonPreview.previewDescription')
          : practiceType === 'en_ett'
            ? t('learn.lessonPreview.descEnEtt')
            : practiceType === 'v2'
              ? t('learn.lessonPreview.descV2')
              : practiceType === 'flashcards'
                ? t('learn.lessonPreview.descFlashcards')
                : t('learn.lessonPreview.description')

        const ctaLabel = isLockedPreview
          ? t('learn.lessonPreview.startPreview')
          : node.status === 'completed'
            ? t('learn.lessonPreview.practiceAgain')
            : practiceType === 'en_ett'
              ? t('learn.lessonPreview.startEnEtt')
              : practiceType === 'v2'
                ? t('learn.lessonPreview.startV2')
                : practiceType === 'flashcards'
                  ? t('learn.lessonPreview.startFlashcards')
                  : node.kind === 'chest'
                    ? t('learn.lessonPreview.startChallenge')
                    : node.kind === 'review'
                      ? t('learn.lessonPreview.startReview')
                      : stepsDone > 0 && totalSteps > 1
                        ? t('learn.lessonPreview.continueStep', {
                            step: currentStep,
                            total: totalSteps,
                          })
                        : t('learn.lessonPreview.startLesson')

        const ctaVariant = isLockedPreview
          ? 'purple'
          : practiceType === 'en_ett'
            ? 'blue'
            : practiceType === 'v2'
              ? 'gold'
              : practiceType === 'flashcards'
                ? 'purple'
                : 'green'

        const targetRoute =
          practiceType === 'en_ett'
            ? `/review/en-ett-sprint?returnTo=/&nodeId=${node.id}${isLockedPreview ? '&preview=1' : ''}`
            : practiceType === 'v2'
              ? `/review/v2-trainer?returnTo=/&nodeId=${node.id}${isLockedPreview ? '&preview=1' : ''}`
              : practiceType === 'flashcards'
                ? `/review/flashcards?returnTo=/&nodeId=${node.id}&mode=due${isLockedPreview ? '&preview=1' : ''}`
                : isLockedPreview
                  ? `/lesson/${node.id}?preview=1`
                  : `/lesson/${node.id}`

        return (
        <div>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold tracking-wide uppercase',
                  badgeClass,
                )}
              >
                {isLockedPreview ? (
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                ) : practiceType === 'en_ett' ? (
                  <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                ) : practiceType === 'v2' ? (
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                ) : practiceType === 'flashcards' ? (
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {badgeLabel}
              </span>
              <h1
                id="lesson-preview-title"
                className="mt-2 text-xl font-extrabold text-[#3C3C3C] dark:text-white"
              >
                {node.title}
              </h1>
              <p className="text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
                {node.subtitle}
                {!isLockedPreview &&
                  ` · ${t('learn.lessonPreview.xpLabel', { xp: node.xpReward })}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('learn.lessonPreview.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Multi-step progress dots */}
          {!isLockedPreview && totalSteps > 1 && (
            <div className="mb-3 flex items-center justify-between rounded-2xl border border-border-light bg-card-light px-3.5 py-2.5 dark:border-border-dark dark:bg-card-dark">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#3C3C3C] dark:text-white">
                  {node.status === 'completed'
                    ? t('learn.lessonPreview.allStepsComplete', { total: totalSteps })
                    : t('learn.lessonPreview.stepLabel', {
                        step: currentStep,
                        total: totalSteps,
                      })}
                </p>
                <p className="text-[11px] font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {currentStep === 1
                    ? t('learn.lessonPreview.step1Focus')
                    : currentStep === 2
                      ? t('learn.lessonPreview.step2Focus')
                      : isSoundSection
                        ? t('learn.lessonPreview.step3FocusSounds')
                        : t('learn.lessonPreview.step3Focus')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
                {Array.from({ length: totalSteps }).map((_, idx) => {
                  const done = idx < stepsDone
                  const isCurrent = node.status !== 'completed' && idx === stepsDone
                  return (
                    <span
                      key={idx}
                      className={cn(
                        'h-3 w-3 rounded-full border-2 transition-colors',
                        done
                          ? 'border-duo-gold bg-duo-gold'
                          : isCurrent
                            ? 'border-duo-green bg-duo-green/40'
                            : 'border-border-light bg-transparent dark:border-border-dark',
                      )}
                    />
                  )
                })}
              </div>
            </div>
          )}

          <p className="mb-4 text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
            {descriptionText}
          </p>

          {lexemes.length > 0 && (
            <DuoCard className="mb-4 space-y-2">
              <div className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                {t('learn.lessonPreview.targetWords')}
              </div>
              <ul className="space-y-2">
                {lexemes.map((lex) => (
                  <li
                    key={lex.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border-light bg-canvas-light px-3 py-2 dark:border-border-dark dark:bg-canvas-dark"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                        {lex.sv}
                      </p>
                      <p className="truncate text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                        {translate(lex).text}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handlePlay(lex)}
                      aria-label={t('learn.lessonPreview.playWord', { word: lex.sv })}
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                        playingId === lex.id
                          ? 'border-duo-blue-lip bg-duo-blue text-white'
                          : 'border-border-light bg-card-light text-duo-blue dark:border-border-dark dark:bg-card-dark',
                      )}
                    >
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </DuoCard>
          )}

          {!practiceType && (
            <DuoCard className="mb-5 space-y-2.5">
              <div className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                {t('learn.lessonPreview.exerciseMix')}
              </div>
              <div className="flex items-center gap-2.5 text-sm font-bold">
                <Puzzle className="h-4 w-4 shrink-0 text-duo-green" aria-hidden="true" />
                <span>{t('learn.lessonPreview.mixWordBank')}</span>
              </div>
              <div className="flex items-center gap-2.5 text-sm font-bold">
                <Headphones className="h-4 w-4 shrink-0 text-duo-blue" aria-hidden="true" />
                <span>{t('learn.lessonPreview.mixListening')}</span>
              </div>
              <div className="flex items-center gap-2.5 text-sm font-bold">
                {isSoundSection ? (
                  <Volume2 className="h-4 w-4 shrink-0 text-duo-purple" aria-hidden="true" />
                ) : (
                  <Keyboard className="h-4 w-4 shrink-0 text-duo-purple" aria-hidden="true" />
                )}
                <span>
                  {isSoundSection
                    ? t('learn.lessonPreview.mixSounds')
                    : t('learn.lessonPreview.mixForced')}
                </span>
              </div>
            </DuoCard>
          )}

          <DuoButton
            variant={ctaVariant}
            size="lg"
            fullWidth
            onClick={() => {
              audioService.stop()
              onClose()
              navigate(targetRoute)
            }}
          >
            <Play className="h-5 w-5 fill-current" aria-hidden="true" />
            <span>{ctaLabel}</span>
          </DuoButton>
        </div>
        )
      })()}
    </dialog>
  )
}
