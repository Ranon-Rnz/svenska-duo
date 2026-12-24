import { Turtle, Volume2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService, type AudioSpeed } from '../../../core/audio/audioService'
import { sfxService } from '../../../core/audio/sfxService'
import type { SoundChoiceExercise as SoundChoiceModel } from '../../../core/exercises/soundExercises'
import { triggerSelectionHaptic } from '../../../core/haptics/hapticsService'
import type { Translatable } from '../../../core/i18n/translation'
import { useAppStore } from '../../../data/stores/useAppStore'
import { useContentTranslation } from '../../../ui/hooks/useContentTranslation'
import { cn } from '../../../ui/utils/cn'

export interface SoundChoiceExerciseProps {
  exercise: SoundChoiceModel
  selectedOptionId: string | null
  locked: boolean
  isCorrectResult: boolean | null
  onSelect: (optionId: string) => void
}

function HighlightedWord({ text, highlight }: { text: string; highlight?: string }) {
  const start = highlight ? text.indexOf(highlight) : -1
  if (!highlight || start < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, start)}
      <span className="text-duo-blue underline decoration-4 underline-offset-8">
        {highlight}
      </span>
      {text.slice(start + highlight.length)}
    </>
  )
}

export function SoundChoiceExercise({
  exercise,
  selectedOptionId,
  locked,
  isCorrectResult,
  onSelect,
}: SoundChoiceExerciseProps) {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const prompt = t(`lesson.sound.prompts.${exercise.mode}`)
  const canPlay = !exercise.audioAfterCheck || locked

  useEffect(() => {
    if (exercise.audioAfterCheck) return undefined
    const timer = window.setTimeout(() => {
      void audioService.playWord(exercise.audioTextSv, exercise.audioFile)
    }, 120)
    return () => {
      window.clearTimeout(timer)
      audioService.stop()
    }
  }, [exercise.audioAfterCheck, exercise.audioFile, exercise.audioTextSv, exercise.id])

  const play = (speed: AudioSpeed) => {
    void audioService.playWord(exercise.audioTextSv, exercise.audioFile, { speed })
  }

  const meaning =
    exercise.meaning?.en && (locked || exercise.promptText)
      ? translate(exercise.meaning as Translatable)
      : null
  const shownWord = locked ? exercise.targetText : exercise.promptText

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">{prompt}</h1>

      <div className="flex min-h-[84px] items-center justify-center gap-4">
        {canPlay && (
          <>
            <button
              type="button"
              onClick={() => play('normal')}
              aria-label={t('lesson.sound.playNormal')}
              className="flex h-20 w-24 items-center justify-center rounded-3xl border-2 border-b-[6px] border-duo-blue-lip bg-duo-blue text-white select-none transition-transform active:translate-y-[3px]"
            >
              <Volume2 className="h-9 w-9" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => play('slow')}
              aria-label={t('lesson.sound.playSlow')}
              className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-b-4 border-border-light bg-card-light text-duo-blue select-none transition-transform active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark"
            >
              <Turtle className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {(shownWord || meaning) && (
        <div className="space-y-1 text-center">
          {shownWord && (
            <p lang="sv" className="text-4xl font-extrabold text-[#3C3C3C] dark:text-white">
              <HighlightedWord text={shownWord} highlight={exercise.highlight} />
            </p>
          )}
          {meaning && (
            <p
              lang={meaning.lang}
              className="text-sm font-bold text-[#777777] dark:text-[#AFAFAF]"
            >
              {meaning.text}
            </p>
          )}
        </div>
      )}

      <div role="radiogroup" aria-label={prompt} className="grid grid-cols-2 gap-2.5">
        {exercise.options.map((option) => {
          const isSelected = selectedOptionId === option.id
          const isCorrectOption = option.id === exercise.correctOptionId
          const isWrongPick = locked && isSelected && isCorrectResult === false
          return (
            <motion.button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={locked}
              animate={isWrongPick ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
              transition={{ duration: 0.32 }}
              onClick={() => {
                if (hapticsEnabled) void triggerSelectionHaptic()
                sfxService.playTapClick()
                onSelect(option.id)
              }}
              className={cn(
                'flex min-h-[64px] items-center justify-center rounded-2xl border-2 border-b-4 px-3 py-3 text-center font-extrabold select-none transition-colors',
                option.labelKey ? 'col-span-2 text-base' : 'text-2xl',
                !locked && 'active:translate-y-[2px]',
                locked && isCorrectOption
                  ? 'border-duo-green bg-duo-green/15 text-duo-green dark:bg-duo-green/20'
                  : isWrongPick
                    ? 'border-duo-red bg-duo-red/15 text-duo-red dark:bg-duo-red/20'
                    : isSelected
                      ? 'border-duo-blue bg-duo-blue/12 text-duo-blue dark:bg-duo-blue/20'
                      : 'border-border-light bg-card-light text-[#3C3C3C] dark:border-border-dark dark:bg-card-dark dark:text-white',
              )}
            >
              {option.labelKey ? (
                t(`lesson.sound.${option.labelKey}`)
              ) : (
                <span lang="sv">{option.text}</span>
              )}
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}
