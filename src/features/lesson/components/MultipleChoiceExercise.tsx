import { Volume2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../../core/audio/audioService'
import { sfxService } from '../../../core/audio/sfxService'
import { resolveSwedishWordAudio } from '../../../core/audio/wordAudioMap'
import type { MultipleChoiceExercise as MultipleChoiceModel } from '../../../core/exercises/exerciseEngine'
import { triggerSelectionHaptic } from '../../../core/haptics/hapticsService'
import { useAppStore } from '../../../data/stores/useAppStore'
import { DuoCard } from '../../../ui/components/DuoCard'
import { cn } from '../../../ui/utils/cn'

export interface MultipleChoiceExerciseProps {
  exercise: MultipleChoiceModel
  selectedOptionId: string | null
  locked: boolean
  isCorrectResult: boolean | null
  onSelect: (optionId: string) => void
}

export function MultipleChoiceExercise({
  exercise,
  selectedOptionId,
  locked,
  isCorrectResult,
  onSelect,
}: MultipleChoiceExerciseProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const translationPrompt =
    exercise.translationLang === 'ru'
      ? t('lesson.mc.promptSvToRu')
      : t('lesson.mc.promptSvToEn')

  useEffect(() => {
    if (exercise.direction === 'sv_to_en' && exercise.audioFile) {
      const timer = window.setTimeout(() => {
        void audioService.playWord(exercise.promptText, exercise.audioFile, {
          speed: 'normal',
        })
      }, 100)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [exercise.audioFile, exercise.direction, exercise.id, exercise.promptText])

  const handleChoose = (
    optionId: string,
    optionText: string,
    audioTextSv?: string,
    audioFile?: string,
  ) => {
    if (locked) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    onSelect(optionId)
    const resolvedFile =
      audioFile ??
      (exercise.direction === 'en_to_sv'
        ? resolveSwedishWordAudio(audioTextSv ?? optionText)
        : undefined)
    if (resolvedFile) {
      void audioService.playWord(audioTextSv ?? optionText, resolvedFile, {
        speed: 'normal',
      })
    } else {
      sfxService.playTapClick()
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
          {exercise.direction === 'sv_to_en'
            ? translationPrompt
            : t('lesson.mc.promptEnToSv')}
        </h1>
      </div>

      <DuoCard elevated className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p
            lang={exercise.direction === 'sv_to_en' ? 'sv' : exercise.translationLang}
            className="text-2xl font-extrabold text-[#3C3C3C] dark:text-white"
          >
            {exercise.promptText}
          </p>
          {exercise.promptSubtext && (
            <p className="mt-0.5 text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
              {exercise.promptSubtext}
            </p>
          )}
        </div>

        {exercise.direction === 'sv_to_en' && exercise.audioFile && (
          <button
            type="button"
            onClick={() => {
              void audioService.playWord(exercise.promptText, exercise.audioFile, {
                speed: 'normal',
              })
            }}
            aria-label={t('lesson.mc.playPromptAudio')}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-b-4 border-duo-blue-lip bg-duo-blue text-white transition-transform active:translate-y-[2px]"
          >
            <Volume2 className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </DuoCard>

      <div
        role="radiogroup"
        aria-label={
          exercise.direction === 'sv_to_en'
            ? translationPrompt
            : t('lesson.mc.promptEnToSv')
        }
        className="space-y-2.5"
      >
        {exercise.options.map((option, idx) => {
          const isSelected = selectedOptionId === option.id
          const isCorrectOption = option.id === exercise.correctOptionId

          let cardStateClass =
            'border-border-light bg-card-light text-[#3C3C3C] dark:border-border-dark dark:bg-card-dark dark:text-white'
          if (locked) {
            if (isCorrectOption) {
              cardStateClass =
                'border-duo-green bg-duo-green/15 text-duo-green dark:bg-duo-green/20'
            } else if (isSelected && isCorrectResult === false) {
              cardStateClass =
                'border-duo-red bg-duo-red/15 text-duo-red dark:bg-duo-red/20'
            }
          } else if (isSelected) {
            cardStateClass =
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
              onClick={() =>
                handleChoose(
                  option.id,
                  option.text,
                  option.audioTextSv,
                  option.audioFile,
                )
              }
              className={cn(
                'flex min-h-[54px] w-full items-center gap-3 rounded-2xl border-2 border-b-4 px-4 py-3 text-left font-bold select-none transition-colors',
                !locked && 'active:translate-y-[2px]',
                cardStateClass,
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 text-xs font-extrabold',
                  isSelected
                    ? 'border-current'
                    : 'border-border-light text-[#777777] dark:border-border-dark dark:text-[#AFAFAF]',
                )}
              >
                {idx + 1}
              </span>
              <span
                lang={exercise.direction === 'en_to_sv' ? 'sv' : exercise.translationLang}
                className="flex-1 text-base font-extrabold"
              >
                {option.text}
              </span>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}
