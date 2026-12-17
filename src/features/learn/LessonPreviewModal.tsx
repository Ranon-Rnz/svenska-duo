import { Headphones, Keyboard, Play, Puzzle, Sparkles, Volume2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { audioService } from '../../core/audio/audioService'
import { triggerLightHaptic } from '../../core/haptics/hapticsService'
import type { LessonNode, Lexeme } from '../../core/types/domain'
import { useAppStore } from '../../data/stores/useAppStore'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { cn } from '../../ui/utils/cn'

export interface LessonPreviewModalProps {
  node: LessonNode | null
  lexemes: Lexeme[]
  onClose: () => void
}

export function LessonPreviewModal({
  node,
  lexemes,
  onClose,
}: LessonPreviewModalProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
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
    if (hapticsEnabled) void triggerLightHaptic()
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
      {node && (
        <div>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-duo-green/15 px-2.5 py-1 text-xs font-extrabold tracking-wide text-duo-green uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {node.kind === 'chest'
                  ? t('learn.lessonPreview.badgeChest')
                  : node.kind === 'review'
                    ? t('learn.lessonPreview.badgeReview')
                    : t('learn.lessonPreview.badge')}
              </span>
              <h1
                id="lesson-preview-title"
                className="mt-2 text-xl font-extrabold text-[#3C3C3C] dark:text-white"
              >
                {node.title}
              </h1>
              <p className="text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
                {node.subtitle} ·{' '}
                {t('learn.lessonPreview.xpLabel', { xp: node.xpReward })}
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

          <p className="mb-4 text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
            {t('learn.lessonPreview.description')}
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
                        {lex.en}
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
              <Keyboard className="h-4 w-4 shrink-0 text-duo-purple" aria-hidden="true" />
              <span>{t('learn.lessonPreview.mixForced')}</span>
            </div>
          </DuoCard>

          <DuoButton
            variant="green"
            size="lg"
            fullWidth
            onClick={() => {
              const targetId = node.id
              audioService.stop()
              onClose()
              navigate(`/lesson/${targetId}`)
            }}
          >
            <Play className="h-5 w-5 fill-current" aria-hidden="true" />
            <span>
              {node.status === 'completed'
                ? t('learn.lessonPreview.practiceAgain')
                : node.kind === 'chest'
                  ? t('learn.lessonPreview.startChallenge')
                  : node.kind === 'review'
                    ? t('learn.lessonPreview.startReview')
                    : t('learn.lessonPreview.startLesson')}
            </span>
          </DuoButton>
        </div>
      )}
    </dialog>
  )
}
