import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../../core/audio/audioService'
import { sfxService } from '../../../core/audio/sfxService'
import type {
  MatchLeftItem,
  MatchPairsExercise as MatchPairsModel,
  MatchRightItem,
} from '../../../core/exercises/exerciseEngine'
import {
  triggerLightHaptic,
  triggerSelectionHaptic,
  triggerWrongHaptic,
} from '../../../core/haptics/hapticsService'
import { useAppStore } from '../../../data/stores/useAppStore'
import { cn } from '../../../ui/utils/cn'

export interface MatchPairsExerciseProps {
  exercise: MatchPairsModel
  locked: boolean
  onPairMistake: (lexemeId: string) => void
  onAllMatched: () => void
}

export function MatchPairsExercise({
  exercise,
  locked,
  onPairMistake,
  onAllMatched,
}: MatchPairsExerciseProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  const [selectedLeft, setSelectedLeft] = useState<MatchLeftItem | null>(null)
  const [selectedRight, setSelectedRight] = useState<MatchRightItem | null>(null)
  const [matchedPairIds, setMatchedPairIds] = useState<Set<string>>(() => new Set())
  const [flashMatchPairId, setFlashMatchPairId] = useState<string | null>(null)
  const [mismatchPair, setMismatchPair] = useState<{
    leftId: string
    rightId: string
  } | null>(null)

  useEffect(() => {
    setSelectedLeft(null)
    setSelectedRight(null)
    setMatchedPairIds(new Set())
    setFlashMatchPairId(null)
    setMismatchPair(null)
  }, [exercise.id])

  const evaluatePair = (left: MatchLeftItem, right: MatchRightItem) => {
    if (left.pairId === right.pairId) {
      if (hapticsEnabled) void triggerLightHaptic()
      sfxService.playTapClick()

      const nextMatched = new Set(matchedPairIds)
      nextMatched.add(left.pairId)
      setMatchedPairIds(nextMatched)
      setFlashMatchPairId(left.pairId)
      setSelectedLeft(null)
      setSelectedRight(null)

      window.setTimeout(() => {
        setFlashMatchPairId((prev) => (prev === left.pairId ? null : prev))
      }, 350)

      if (nextMatched.size >= exercise.pairs.length) {
        onAllMatched()
      }
      return
    }

    if (hapticsEnabled) void triggerWrongHaptic()
    sfxService.playWrongThud()
    setMismatchPair({ leftId: left.id, rightId: right.id })
    setSelectedLeft(null)
    setSelectedRight(null)
    onPairMistake(left.lexemeId)

    window.setTimeout(() => {
      setMismatchPair((prev) =>
        prev && prev.leftId === left.id && prev.rightId === right.id ? null : prev,
      )
    }, 480)
  }

  const handleLeftTap = (item: MatchLeftItem) => {
    if (locked || matchedPairIds.has(item.pairId) || mismatchPair) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    void audioService.playWord(item.text, item.audioFile, { speed: 'normal' })

    if (selectedLeft?.id === item.id) {
      setSelectedLeft(null)
      return
    }
    if (selectedRight) {
      evaluatePair(item, selectedRight)
      return
    }
    setSelectedLeft(item)
  }

  const handleRightTap = (item: MatchRightItem) => {
    if (locked || matchedPairIds.has(item.pairId) || mismatchPair) return
    if (hapticsEnabled) void triggerSelectionHaptic()
    sfxService.playTapClick()

    if (selectedRight?.id === item.id) {
      setSelectedRight(null)
      return
    }
    if (selectedLeft) {
      evaluatePair(selectedLeft, item)
      return
    }
    setSelectedRight(item)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
          {t('lesson.match.prompt')}
        </h1>
        <span className="shrink-0 text-xs font-extrabold tabular-nums text-[#777777] dark:text-[#AFAFAF]">
          {t('lesson.match.progress', {
            matched: matchedPairIds.size,
            total: exercise.pairs.length,
          })}
        </span>
      </div>

      <div className="grid grid-cols-2 auto-rows-fr gap-2.5">
        {/* Left Column: Swedish */}
        <div className="contents">
          {exercise.leftItems.map((item, rowIdx) => {
            const isMatched = matchedPairIds.has(item.pairId)
            const isSelected = selectedLeft?.id === item.id
            const isMismatch = mismatchPair?.leftId === item.id
            const isFlashing = flashMatchPairId === item.pairId

            return (
              <motion.button
                key={item.id}
                type="button"
                disabled={locked || isMatched}
                style={{ gridColumn: 1, gridRow: rowIdx + 1 }}
                animate={isMismatch ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
                transition={{ duration: 0.32 }}
                onClick={() => handleLeftTap(item)}
                lang="sv"
                className={cn(
                  'flex h-full min-h-[60px] w-full items-center justify-center rounded-2xl border-2 border-b-4 px-2.5 py-2 text-center text-[13px] leading-snug font-extrabold select-none transition-colors',
                  isMatched && !isFlashing
                    ? 'border-border-light/50 bg-border-light/40 text-[#9A9A9A] opacity-45 dark:border-border-dark/50 dark:bg-border-dark/40 dark:text-[#667882]'
                    : isFlashing
                      ? 'border-duo-green bg-duo-green/20 text-duo-green'
                      : isMismatch
                        ? 'border-duo-red bg-duo-red/20 text-duo-red'
                        : isSelected
                          ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                          : 'border-border-light bg-card-light text-[#3C3C3C] active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark dark:text-white',
                )}
              >
                {item.text}
              </motion.button>
            )
          })}
        </div>

        {/* Right Column: English */}
        <div className="contents">
          {exercise.rightItems.map((item, rowIdx) => {
            const isMatched = matchedPairIds.has(item.pairId)
            const isSelected = selectedRight?.id === item.id
            const isMismatch = mismatchPair?.rightId === item.id
            const isFlashing = flashMatchPairId === item.pairId

            return (
              <motion.button
                key={item.id}
                type="button"
                disabled={locked || isMatched}
                style={{ gridColumn: 2, gridRow: rowIdx + 1 }}
                animate={isMismatch ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
                transition={{ duration: 0.32 }}
                onClick={() => handleRightTap(item)}
                lang="en"
                className={cn(
                  'flex h-full min-h-[60px] w-full items-center justify-center rounded-2xl border-2 border-b-4 px-2.5 py-2 text-center text-[13px] leading-snug font-extrabold select-none transition-colors',
                  isMatched && !isFlashing
                    ? 'border-border-light/50 bg-border-light/40 text-[#9A9A9A] opacity-45 dark:border-border-dark/50 dark:bg-border-dark/40 dark:text-[#667882]'
                    : isFlashing
                      ? 'border-duo-green bg-duo-green/20 text-duo-green'
                      : isMismatch
                        ? 'border-duo-red bg-duo-red/20 text-duo-red'
                        : isSelected
                          ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                          : 'border-border-light bg-card-light text-[#3C3C3C] active:translate-y-[2px] dark:border-border-dark dark:bg-card-dark dark:text-white',
                )}
              >
                {item.text}
              </motion.button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
