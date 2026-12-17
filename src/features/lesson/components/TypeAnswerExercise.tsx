import { Volume2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../../core/audio/audioService'
import { sfxService } from '../../../core/audio/sfxService'
import type { TypeAnswerExercise as TypeAnswerModel } from '../../../core/exercises/exerciseEngine'
import { triggerSelectionHaptic } from '../../../core/haptics/hapticsService'
import { useAppStore } from '../../../data/stores/useAppStore'
import { DuoCard } from '../../../ui/components/DuoCard'
import { cn } from '../../../ui/utils/cn'

export interface TypeAnswerExerciseProps {
  exercise: TypeAnswerModel
  value: string
  locked: boolean
  isCorrectResult: boolean | null
  onChange: (nextValue: string) => void
  onSubmitOrContinue: () => void
}

const SWEDISH_CHARS = ['å', 'ä', 'ö'] as const

export function TypeAnswerExercise({
  exercise,
  value,
  locked,
  isCorrectResult,
  onChange,
  onSubmitOrContinue,
}: TypeAnswerExerciseProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const inputId = useId()

  useEffect(() => {
    pendingCaretRef.current = null
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 60)
    return () => window.clearTimeout(timer)
  }, [exercise.id])

  useLayoutEffect(() => {
    if (pendingCaretRef.current === null) return
    const caret = pendingCaretRef.current
    pendingCaretRef.current = null
    const input = inputRef.current
    if (!input) return
    if (document.activeElement !== input) {
      input.focus()
    }
    input.setSelectionRange(caret, caret)
  }, [value])

  const insertSwedishChar = (char: string) => {
    if (locked) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    sfxService.playTapClick()

    const input = inputRef.current
    if (!input) {
      onChange(`${value}${char}`)
      return
    }

    const start = input.selectionStart ?? value.length
    const end = input.selectionEnd ?? value.length
    const nextValue = `${value.slice(0, start)}${char}${value.slice(end)}`
    const nextCaret = start + char.length
    pendingCaretRef.current = nextCaret
    onChange(nextValue)
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
        {exercise.variant === 'cloze_sv'
          ? t('lesson.type.promptCloze')
          : t('lesson.type.promptTranslate')}
      </h1>

      <DuoCard elevated className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-lg font-extrabold text-[#3C3C3C] dark:text-white">
              {exercise.promptEn}
            </p>
            {exercise.variant === 'cloze_sv' && (
              <p
                lang="sv"
                className="text-base font-bold leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]"
              >
                <span>{exercise.clozeBefore}</span>
                <span className="mx-1 inline-block min-w-[72px] rounded-lg border-b-2 border-duo-blue bg-duo-blue/12 px-2 py-0.5 text-center font-extrabold text-duo-blue">
                  {value.trim() || '____'}
                </span>
                <span>{exercise.clozeAfter}</span>
              </p>
            )}
          </div>

          {exercise.variant === 'cloze_sv' && exercise.audioFile && (
            <button
              type="button"
              onClick={() => {
                if (hapticsEnabled) void triggerSelectionHaptic()
                if (exercise.audioTextSv) {
                  void audioService.playWord(exercise.audioTextSv, exercise.audioFile, {
                    speed: 'normal',
                  })
                }
              }}
              aria-label={t('lesson.type.playSentence')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 border-duo-blue-lip bg-duo-blue text-white transition-transform active:translate-y-[2px]"
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </DuoCard>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmitOrContinue()
        }}
        className="space-y-3"
      >
        {/* Quick-insert å / ä / ö bar */}
        <div className="flex items-center gap-2">
          {SWEDISH_CHARS.map((char) => (
            <button
              key={char}
              type="button"
              disabled={locked}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSwedishChar(char)}
              aria-label={t('lesson.type.quickInsertAria', { char })}
              className={cn(
                'flex h-11 min-w-[48px] items-center justify-center rounded-xl border-2 border-b-4 px-3.5 text-base font-extrabold select-none transition-transform',
                locked
                  ? 'border-border-light/60 bg-card-light/60 text-[#9A9A9A] dark:border-border-dark/60 dark:bg-card-dark/60'
                  : 'border-border-light bg-card-light text-[#3C3C3C] active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark dark:text-white',
              )}
            >
              {char}
            </button>
          ))}
        </div>

        <motion.div
          animate={
            locked && isCorrectResult === false
              ? { x: [0, -6, 6, -4, 4, 0] }
              : { x: 0 }
          }
          transition={{ duration: 0.32 }}
          className="space-y-1.5"
        >
          <label
            htmlFor={inputId}
            className="block text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]"
          >
            {t('lesson.type.inputLabel')}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            name="swedishAnswer"
            type="text"
            lang="sv"
            value={value}
            readOnly={locked}
            onChange={(e) => {
              if (!locked) onChange(e.target.value)
            }}
            placeholder={t('lesson.type.inputPlaceholder')}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            className={cn(
              'min-h-[52px] w-full rounded-2xl border-2 px-4 py-3 text-base font-bold outline-none transition-colors',
              locked && isCorrectResult === true
                ? 'border-duo-green bg-duo-green/10 text-duo-green'
                : locked && isCorrectResult === false
                  ? 'border-duo-red bg-duo-red/10 text-duo-red'
                  : 'border-border-light bg-card-light text-[#3C3C3C] focus:border-duo-blue dark:border-border-dark dark:bg-card-dark dark:text-white dark:focus:border-duo-blue',
            )}
          />
        </motion.div>
      </form>
    </div>
  )
}
