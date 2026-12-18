import { BookOpen, Turtle, Volume2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../core/audio/audioService'
import type { CourseUnit, PhraseChunk } from '../../core/types/domain'
import {
  VISUAL_GRAMMAR_CARDS_BY_UNIT,
  type VisualCardTone,
} from '../../data/curriculum/visualGrammarCards'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { cn } from '../../ui/utils/cn'

const VISUAL_TONE_CLASSES: Record<VisualCardTone, string> = {
  purple: 'border-duo-purple/50 bg-duo-purple/15 text-duo-purple',
  blue: 'border-duo-blue/50 bg-duo-blue/15 text-duo-blue',
  green: 'border-duo-green/50 bg-duo-green/15 text-duo-green',
  gold: 'border-duo-gold/50 bg-duo-gold/15 text-[#9A6E00] dark:text-duo-gold',
}

export interface GuidebookModalProps {
  unit: CourseUnit | null
  onClose: () => void
}

export function GuidebookModal({ unit, onClose }: GuidebookModalProps) {
  const { t, i18n } = useTranslation()
  const isRu = i18n.language.toLowerCase().startsWith('ru')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null)

  useBackButtonHandler(() => {
    audioService.stop()
    onClose()
    return true
  }, Boolean(unit))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (unit && !dialog.open) {
      dialog.showModal()
    } else if (!unit && dialog.open) {
      dialog.close()
    }
  }, [unit])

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

  const handlePlayExample = async (
    example: PhraseChunk,
    speed: 'normal' | 'slow',
  ) => {
    const key = `${example.id}-${speed}`
    setActiveAudioId(key)
    await audioService.playWord(example.sv, example.audioFile, { speed })
    window.setTimeout(() => {
      setActiveAudioId((prev) => (prev === key ? null : prev))
    }, 650)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="guidebook-title"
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
      {unit && (
        <div>
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-duo-purple/20 text-duo-purple">
                <BookOpen className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-extrabold tracking-wider text-duo-purple uppercase">
                  {t('learn.guidebookModal.badge', { order: unit.order })}
                </p>
                <h1
                  id="guidebook-title"
                  className="text-lg font-extrabold leading-tight text-[#3C3C3C] dark:text-white"
                >
                  {unit.title}
                </h1>
                <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                  {unit.subtitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('learn.guidebookModal.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3">
            {/* Visual Grammar Cards */}
            {VISUAL_GRAMMAR_CARDS_BY_UNIT[unit.id] &&
              VISUAL_GRAMMAR_CARDS_BY_UNIT[unit.id].length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-extrabold tracking-wider text-duo-blue uppercase">
                    {t('learn.guidebookModal.visualGrammarLabel')}
                  </p>
                  {VISUAL_GRAMMAR_CARDS_BY_UNIT[unit.id].map((card) => (
                    <DuoCard
                      key={card.id}
                      elevated
                      className="space-y-2.5 border-duo-blue/35"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-lg bg-duo-blue/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-duo-blue uppercase">
                          {t(card.badgeKey)}
                        </span>
                      </div>
                      <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                        {t(card.titleKey)}
                      </h2>
                      <p className="text-xs font-semibold text-[#5A5A5A] dark:text-[#C5D1D8]">
                        {t(card.captionKey)}
                      </p>
                      {card.slots && (
                        <div
                          className={cn(
                            'grid gap-1.5',
                            card.slots.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
                          )}
                        >
                          {card.slots.map((slot, sIdx) => {
                            const primaryText = slot.labelKey
                              ? t(slot.labelKey)
                              : (slot.label ?? '')
                            const secondaryText = slot.sublabelKey
                              ? t(slot.sublabelKey)
                              : slot.labelKey
                                ? slot.label
                                : undefined
                            return (
                              <div
                                key={`${card.id}-slot-${sIdx}`}
                                className={cn(
                                  'rounded-xl border-2 px-2 py-2 text-center',
                                  VISUAL_TONE_CLASSES[slot.tone],
                                )}
                              >
                                <p
                                  lang={slot.labelKey ? undefined : 'sv'}
                                  className="text-xs font-extrabold leading-tight"
                                >
                                  {primaryText}
                                </p>
                                {secondaryText && (
                                  <p className="mt-0.5 text-[10px] font-bold text-[#4B4B4B] dark:text-[#D9E2E6]">
                                    {secondaryText}
                                  </p>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                      {card.rows && (
                        <div className="space-y-1.5">
                          {card.rows.map((row, rIdx) => (
                            <div
                              key={`${card.id}-row-${rIdx}`}
                              className="grid grid-cols-2 gap-2"
                            >
                              <div className="rounded-xl border border-duo-blue/40 bg-duo-blue/10 p-2">
                                <span className="block text-[10px] font-extrabold text-duo-blue uppercase">
                                  {t(row.leftBadgeKey)}
                                </span>
                                <span
                                  lang="sv"
                                  className="mt-0.5 block text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {row.leftText}
                                </span>
                              </div>
                              <div className="rounded-xl border border-duo-purple/40 bg-duo-purple/10 p-2">
                                <span className="block text-[10px] font-extrabold text-duo-purple uppercase">
                                  {t(row.rightBadgeKey)}
                                </span>
                                <span
                                  lang="sv"
                                  className="mt-0.5 block text-xs font-extrabold text-[#3C3C3C] dark:text-white"
                                >
                                  {row.rightText}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </DuoCard>
                  ))}
                </div>
              )}

            {unit.guidebook.map((tip, idx) => {
              const tipTitle = isRu ? (tip.titleRu ?? tip.title) : tip.title
              const tipSummary = isRu ? (tip.summaryRu ?? tip.summary) : tip.summary
              const tipBullets = isRu
                ? (tip.ruleBulletsRu && tip.ruleBulletsRu.length > 0
                    ? tip.ruleBulletsRu
                    : tip.ruleBullets)
                : tip.ruleBullets

              return (
              <DuoCard key={tip.id} className="space-y-2.5">
                <h2
                  className={cn(
                    'text-sm font-extrabold',
                    idx % 2 === 0 ? 'text-duo-purple' : 'text-duo-blue',
                  )}
                >
                  {tipTitle}
                </h2>
                <p className="text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
                  {tipSummary}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed font-semibold text-[#5A5A5A] dark:text-[#C5D1D8]">
                  {tipBullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>

                {tip.examples.length > 0 && (
                  <div className="space-y-2 border-t border-border-light pt-2.5 dark:border-border-dark">
                    <p className="text-[11px] font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
                      {t('learn.guidebookModal.examplesLabel')}
                    </p>
                    {tip.examples.map((ex) => {
                      const normalActive = activeAudioId === `${ex.id}-normal`
                      const slowActive = activeAudioId === `${ex.id}-slow`
                      const exampleTranslation = isRu ? (ex.ru ?? ex.en) : ex.en
                      return (
                        <div
                          key={ex.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border-light bg-canvas-light p-2.5 dark:border-border-dark dark:bg-canvas-dark"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                              {ex.sv}
                            </p>
                            <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                              {exampleTranslation}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handlePlayExample(ex, 'normal')}
                              aria-label={t('learn.guidebookModal.playNormal', {
                                text: ex.sv,
                              })}
                              className={cn(
                                'flex h-11 w-11 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                                normalActive
                                  ? 'border-duo-blue-lip bg-duo-blue text-white'
                                  : 'border-border-light bg-card-light text-duo-blue dark:border-border-dark dark:bg-card-dark',
                              )}
                            >
                              <Volume2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePlayExample(ex, 'slow')}
                              aria-label={t('learn.guidebookModal.playSlow', {
                                text: ex.sv,
                              })}
                              className={cn(
                                'flex h-11 w-11 items-center justify-center rounded-xl border-2 border-b-4 transition-transform active:translate-y-[2px]',
                                slowActive
                                  ? 'border-duo-purple-lip bg-duo-purple text-[#1F1726]'
                                  : 'border-border-light bg-card-light text-duo-purple dark:border-border-dark dark:bg-card-dark',
                              )}
                            >
                              <Turtle className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </DuoCard>
              )
            })}
          </div>

          <div className="mt-5">
            <DuoButton variant="purple" fullWidth onClick={onClose}>
              {t('learn.guidebookModal.close')}
            </DuoButton>
          </div>
        </div>
      )}
    </dialog>
  )
}
