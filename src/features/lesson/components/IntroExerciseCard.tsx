import { Sparkles, Turtle, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../../core/audio/audioService'
import type { IntroExercise } from '../../../core/exercises/exerciseEngine'
import { DuoButton } from '../../../ui/components/DuoButton'
import { DuoCard } from '../../../ui/components/DuoCard'
import { useContentTranslation } from '../../../ui/hooks/useContentTranslation'
import { cn } from '../../../ui/utils/cn'

export interface IntroExerciseCardProps {
  exercise: IntroExercise
}

export function IntroExerciseCard({ exercise }: IntroExerciseCardProps) {
  const { t } = useTranslation()
  const translate = useContentTranslation()
  const [activeAudio, setActiveAudio] = useState<'word-normal' | 'word-slow' | 'chunk' | null>(
    null,
  )

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void audioService.playWord(exercise.lexeme.sv, exercise.lexeme.audioFile, {
        speed: 'normal',
      })
    }, 120)
    return () => {
      window.clearTimeout(timer)
      audioService.stop()
    }
  }, [exercise.id, exercise.lexeme.audioFile, exercise.lexeme.sv])

  const playClip = async (
    key: 'word-normal' | 'word-slow' | 'chunk',
    textSv: string,
    audioFile: string,
    speed: 'normal' | 'slow',
  ) => {
    setActiveAudio(key)
    await audioService.playWord(textSv, audioFile, { speed })
    window.setTimeout(() => {
      setActiveAudio((prev) => (prev === key ? null : prev))
    }, 650)
  }

  const { lexeme, chunk, inflectionsSummary } = exercise
  const lexemeTranslation = translate(lexeme)
  const chunkTranslation = translate(chunk)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-duo-purple/20 px-3 py-1 text-xs font-extrabold tracking-wide text-duo-purple uppercase">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t('lesson.intro.badge')}
        </span>
        {lexeme.gender && (
          <span
            className={cn(
              'rounded-full px-2.5 py-1 text-xs font-extrabold uppercase',
              lexeme.gender === 'en'
                ? 'bg-duo-blue/15 text-duo-blue'
                : 'bg-duo-purple/20 text-duo-purple',
            )}
          >
            {lexeme.gender}
          </span>
        )}
        <span className="rounded-full bg-border-light px-2.5 py-1 text-xs font-extrabold text-[#777777] uppercase dark:bg-border-dark dark:text-[#AFAFAF]">
          {lexeme.partOfSpeech}
        </span>
      </div>

      <DuoCard elevated className="space-y-5 p-5 text-center">
        <div>
          <h1
            lang="sv"
            className="text-3xl font-extrabold tracking-tight text-[#3C3C3C] dark:text-white"
          >
            {lexeme.sv}
          </h1>
          <p className="mt-1 text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
            {lexeme.ipa}
          </p>
          <p
            lang={lexemeTranslation.lang}
            className="mt-3 text-xl font-extrabold text-duo-green"
          >
            {lexemeTranslation.text}
          </p>
          {inflectionsSummary && (
            <p
              lang="sv"
              className="mt-2 text-xs font-bold text-[#777777] dark:text-[#AFAFAF]"
            >
              {inflectionsSummary}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <DuoButton
            variant="blue"
            size="md"
            onClick={() =>
              void playClip('word-normal', lexeme.sv, lexeme.audioFile, 'normal')
            }
          >
            <Volume2 className="h-5 w-5" aria-hidden="true" />
            <span>{t('lesson.intro.playNormal')}</span>
          </DuoButton>
          <DuoButton
            variant={activeAudio === 'word-slow' ? 'purple' : 'neutral'}
            size="md"
            onClick={() =>
              void playClip('word-slow', lexeme.sv, lexeme.audioFile, 'slow')
            }
          >
            <Turtle className="h-5 w-5" aria-hidden="true" />
            <span>{t('lesson.intro.playSlow')}</span>
          </DuoButton>
        </div>
      </DuoCard>

      <DuoCard className="space-y-2">
        <p className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
          {t('lesson.intro.exampleLabel')}
        </p>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p lang="sv" className="text-base font-extrabold text-[#3C3C3C] dark:text-white">
              {chunk.sv}
            </p>
            <p
              lang={chunkTranslation.lang}
              className="text-sm font-semibold text-[#777777] dark:text-[#AFAFAF]"
            >
              {chunkTranslation.text}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void playClip('chunk', chunk.sv, chunk.audioFile, 'normal')}
            aria-label={t('lesson.type.playSentence')}
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
              activeAudio === 'chunk'
                ? 'border-duo-blue-lip bg-duo-blue text-white'
                : 'border-border-light bg-canvas-light text-duo-blue dark:border-border-dark dark:bg-canvas-dark',
            )}
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </DuoCard>
    </div>
  )
}
