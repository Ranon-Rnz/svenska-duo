import { RotateCcw, Volume2 } from 'lucide-react'
import { LayoutGroup, motion } from 'framer-motion'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../../core/audio/audioService'
import { sfxService } from '../../../core/audio/sfxService'
import { resolveSwedishWordAudio } from '../../../core/audio/wordAudioMap'
import type {
  TileAssemblyExercise as TileAssemblyModel,
  TileToken,
} from '../../../core/exercises/exerciseEngine'
import { triggerSelectionHaptic } from '../../../core/haptics/hapticsService'
import { useAppStore } from '../../../data/stores/useAppStore'
import { DuoCard } from '../../../ui/components/DuoCard'
import { cn } from '../../../ui/utils/cn'

export interface TileAssemblyExerciseProps {
  exercise: TileAssemblyModel
  selectedTokenIds: string[]
  locked: boolean
  isCorrectResult: boolean | null
  onToggleToken: (tokenId: string) => void
  onClearTokens: () => void
}

const TILE_SPRING = { type: 'spring' as const, stiffness: 520, damping: 36 }

export function TileAssemblyExercise({
  exercise,
  selectedTokenIds,
  locked,
  isCorrectResult,
  onToggleToken,
  onClearTokens,
}: TileAssemblyExerciseProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const translationPrompt =
    exercise.translationLang === 'ru'
      ? t('lesson.tiles.promptSvToRu')
      : t('lesson.tiles.promptSvToEn')

  useEffect(() => {
    if (exercise.direction === 'sv_to_en' && exercise.audioFile) {
      const timer = window.setTimeout(() => {
        void audioService.playWord(exercise.sourceSentence, exercise.audioFile, {
          speed: 'normal',
        })
      }, 100)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [exercise.audioFile, exercise.direction, exercise.id, exercise.sourceSentence])

  const tokenById = new Map<string, TileToken>(
    exercise.bankTokens.map((tok) => [tok.id, tok]),
  )
  const selectedSet = new Set(selectedTokenIds)
  const selectedTokens = selectedTokenIds
    .map((id) => tokenById.get(id))
    .filter((tok): tok is TileToken => Boolean(tok))

  const handleTapToken = (tok: TileToken) => {
    if (locked) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    if (exercise.direction === 'en_to_sv') {
      const tileAudio = resolveSwedishWordAudio(tok.text)
      if (tileAudio) {
        void audioService.playWord(tok.text, tileAudio, { speed: 'normal' })
      } else {
        sfxService.playTapClick()
      }
    } else {
      sfxService.playTapClick()
    }
    onToggleToken(tok.id)
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
        {exercise.direction === 'sv_to_en'
          ? translationPrompt
          : t('lesson.tiles.promptEnToSv')}
      </h1>

      <DuoCard elevated className="flex items-center justify-between gap-3 p-4">
        <p
          lang={exercise.direction === 'sv_to_en' ? 'sv' : exercise.translationLang}
          className="text-lg font-extrabold leading-snug text-[#3C3C3C] dark:text-white"
        >
          {exercise.sourceSentence}
        </p>
        {exercise.direction === 'sv_to_en' && exercise.audioFile && (
          <button
            type="button"
            onClick={() => {
              void audioService.playWord(
                exercise.sourceSentence,
                exercise.audioFile,
                { speed: 'normal' },
              )
            }}
            aria-label={t('lesson.tiles.playPromptAudio')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-b-4 border-duo-blue-lip bg-duo-blue text-white transition-transform active:translate-y-[2px]"
          >
            <Volume2 className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </DuoCard>

      <LayoutGroup id={`tiles-${exercise.id}`}>
        {/* Answer Tray */}
        <motion.div
          animate={
            locked && isCorrectResult === false
              ? { x: [0, -6, 6, -4, 4, 0] }
              : { x: 0 }
          }
          transition={{ duration: 0.32 }}
          className={cn(
            'min-h-[104px] rounded-2xl border-2 border-dashed p-3 transition-colors',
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
                layoutId={`tile-${exercise.id}-${tok.id}`}
                transition={TILE_SPRING}
                type="button"
                disabled={locked}
                onClick={() => handleTapToken(tok)}
                aria-label={t('lesson.tiles.removeToken', { token: tok.text })}
                lang={exercise.direction === 'en_to_sv' ? 'sv' : exercise.translationLang}
                className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-b-4 border-duo-blue bg-canvas-light px-3.5 py-2 text-sm font-extrabold text-[#3C3C3C] select-none active:translate-y-[2px] dark:bg-canvas-dark dark:text-white"
              >
                {tok.text}
              </motion.button>
            ))}
          </div>
        </motion.div>

        {/* Word Bank */}
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {exercise.bankTokens.map((tok) => {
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
                layoutId={`tile-${exercise.id}-${tok.id}`}
                transition={TILE_SPRING}
                type="button"
                disabled={locked}
                onClick={() => handleTapToken(tok)}
                aria-label={t('lesson.tiles.addToken', { token: tok.text })}
                lang={exercise.direction === 'en_to_sv' ? 'sv' : exercise.translationLang}
                className="min-h-[44px] min-w-[44px] rounded-xl border-2 border-b-4 border-border-light bg-card-light px-3.5 py-2 text-sm font-extrabold text-[#3C3C3C] select-none active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark dark:text-white"
              >
                {tok.text}
              </motion.button>
            )
          })}
        </div>
      </LayoutGroup>
    </div>
  )
}
