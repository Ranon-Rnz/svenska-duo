import { RotateCcw, Turtle, Volume2 } from 'lucide-react'
import { LayoutGroup, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../../core/audio/audioService'
import { sfxService } from '../../../core/audio/sfxService'
import { resolveSwedishWordAudio } from '../../../core/audio/wordAudioMap'
import type {
  ListeningExercise as ListeningModel,
  TileToken,
} from '../../../core/exercises/exerciseEngine'
import { triggerSelectionHaptic } from '../../../core/haptics/hapticsService'
import { useAppStore } from '../../../data/stores/useAppStore'
import { cn } from '../../../ui/utils/cn'

export interface ListeningExerciseProps {
  exercise: ListeningModel
  selectedOptionId: string | null
  selectedTokenIds: string[]
  locked: boolean
  isCorrectResult: boolean | null
  onSelectOption: (optionId: string) => void
  onToggleToken: (tokenId: string) => void
  onClearTokens: () => void
}

const TILE_SPRING = { type: 'spring' as const, stiffness: 520, damping: 36 }

export function ListeningExercise({
  exercise,
  selectedOptionId,
  selectedTokenIds,
  locked,
  isCorrectResult,
  onSelectOption,
  onToggleToken,
  onClearTokens,
}: ListeningExerciseProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const [activeSpeed, setActiveSpeed] = useState<'normal' | 'slow' | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void audioService.playWord(exercise.audioTextSv, exercise.audioFile, {
        speed: 'normal',
      })
    }, 120)
    return () => {
      window.clearTimeout(timer)
      audioService.stop()
    }
  }, [exercise.audioFile, exercise.audioTextSv, exercise.id])

  const playClip = async (speed: 'normal' | 'slow') => {
    setActiveSpeed(speed)
    await audioService.playWord(exercise.audioTextSv, exercise.audioFile, { speed })
    window.setTimeout(() => {
      setActiveSpeed((prev) => (prev === speed ? null : prev))
    }, 650)
  }

  const bankTokens = exercise.bankTokens ?? []
  const tokenById = new Map<string, TileToken>(bankTokens.map((tok) => [tok.id, tok]))
  const selectedSet = new Set(selectedTokenIds)
  const selectedTokens = selectedTokenIds
    .map((id) => tokenById.get(id))
    .filter((tok): tok is TileToken => Boolean(tok))

  const handleTapTile = (tok: TileToken) => {
    if (locked) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    const tileAudio = resolveSwedishWordAudio(tok.text)
    if (tileAudio) {
      void audioService.playWord(tok.text, tileAudio, { speed: 'normal' })
    } else {
      sfxService.playTapClick()
    }
    onToggleToken(tok.id)
  }

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
        {exercise.variant === 'tile_assembly'
          ? t('lesson.listening.promptTiles')
          : t('lesson.listening.promptMc')}
      </h1>

      {/* Large Speaker & Turtle Buttons */}
      <div className="flex items-center justify-center gap-4 py-2">
        <button
          type="button"
          onClick={() => void playClip('normal')}
          aria-label={t('lesson.listening.playNormal')}
          className={cn(
            'flex h-20 w-24 items-center justify-center rounded-3xl border-2 border-b-[6px] border-duo-blue-lip bg-duo-blue text-white shadow-sm select-none transition-transform active:translate-y-[3px]',
            activeSpeed === 'normal' && 'brightness-110',
          )}
        >
          <Volume2 className="h-9 w-9" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void playClip('slow')}
          aria-label={t('lesson.listening.playSlow')}
          className={cn(
            'flex h-16 min-w-[68px] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 border-b-4 px-3 select-none transition-transform active:translate-y-[2px]',
            activeSpeed === 'slow'
              ? 'border-duo-purple-lip bg-duo-purple text-[#1F1726]'
              : 'border-border-light bg-card-light text-duo-blue dark:border-border-dark dark:bg-card-dark',
          )}
        >
          <Turtle className="h-6 w-6" aria-hidden="true" />
          <span className="text-[11px] font-extrabold">{t('lesson.listening.slowTag')}</span>
        </button>
      </div>

      {exercise.variant === 'multiple_choice' && exercise.options && (
        <div
          role="radiogroup"
          aria-label={t('lesson.listening.promptMc')}
          className="space-y-2.5"
        >
          {exercise.options.map((option, idx) => {
            const isSelected = selectedOptionId === option.id
            const isCorrectOption = option.id === exercise.correctOptionId

            let stateClass =
              'border-border-light bg-card-light text-[#3C3C3C] dark:border-border-dark dark:bg-card-dark dark:text-white'
            if (locked) {
              if (isCorrectOption) {
                stateClass =
                  'border-duo-green bg-duo-green/15 text-duo-green dark:bg-duo-green/20'
              } else if (isSelected && isCorrectResult === false) {
                stateClass =
                  'border-duo-red bg-duo-red/15 text-duo-red dark:bg-duo-red/20'
              }
            } else if (isSelected) {
              stateClass =
                'border-duo-blue bg-duo-blue/12 text-duo-blue dark:bg-duo-blue/20'
            }

            const wrongShake = locked && isSelected && isCorrectResult === false

            return (
              <motion.button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={locked}
                animate={wrongShake ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
                transition={{ duration: 0.32 }}
                onClick={() => {
                  if (locked) return
                  if (hapticsEnabled) void triggerSelectionHaptic()
                  sfxService.playTapClick()
                  onSelectOption(option.id)
                }}
                className={cn(
                  'flex min-h-[54px] w-full items-center gap-3 rounded-2xl border-2 border-b-4 px-4 py-3 text-left font-bold select-none transition-colors',
                  !locked && 'active:translate-y-[2px]',
                  stateClass,
                )}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-current/30 text-xs font-extrabold">
                  {idx + 1}
                </span>
                <span lang="sv" className="flex-1 text-base font-extrabold">
                  {option.text}
                </span>
              </motion.button>
            )
          })}
        </div>
      )}

      {exercise.variant === 'tile_assembly' && (
        <LayoutGroup id={`listen-tiles-${exercise.id}`}>
          <div className="space-y-4">
            <motion.div
              animate={
                locked && isCorrectResult === false
                  ? { x: [0, -6, 6, -4, 4, 0] }
                  : { x: 0 }
              }
              transition={{ duration: 0.32 }}
              className={cn(
                'min-h-[98px] rounded-2xl border-2 border-dashed p-3',
                locked && isCorrectResult === true
                  ? 'border-duo-green bg-duo-green/10'
                  : locked && isCorrectResult === false
                    ? 'border-duo-red bg-duo-red/10'
                    : 'border-border-light bg-card-light/60 dark:border-border-dark dark:bg-card-dark/60',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                  {t('lesson.tiles.answerTrayLabel')}
                </span>
                {selectedTokens.length > 0 && !locked && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearTokens()
                    }}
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
                    layoutId={`listen-tile-${exercise.id}-${tok.id}`}
                    transition={TILE_SPRING}
                    type="button"
                    disabled={locked}
                    onClick={() => handleTapTile(tok)}
                    aria-label={t('lesson.tiles.removeToken', { token: tok.text })}
                    lang="sv"
                    className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-b-4 border-duo-blue bg-canvas-light px-3.5 py-2 text-sm font-extrabold text-[#3C3C3C] select-none active:translate-y-[2px] dark:bg-canvas-dark dark:text-white"
                  >
                    {tok.text}
                  </motion.button>
                ))}
              </div>
            </motion.div>

            <div className="flex flex-wrap justify-center gap-2">
              {bankTokens.map((tok) => {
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
                    layoutId={`listen-tile-${exercise.id}-${tok.id}`}
                    transition={TILE_SPRING}
                    type="button"
                    disabled={locked}
                    onClick={() => handleTapTile(tok)}
                    aria-label={t('lesson.tiles.addToken', { token: tok.text })}
                    lang="sv"
                    className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-b-4 border-border-light bg-card-light px-3.5 py-2 text-sm font-extrabold text-[#3C3C3C] select-none active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark dark:text-white"
                  >
                    {tok.text}
                  </motion.button>
                )
              })}
            </div>
          </div>
        </LayoutGroup>
      )}
    </div>
  )
}
