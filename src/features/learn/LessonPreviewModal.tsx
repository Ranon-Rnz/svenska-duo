import { Headphones, Keyboard, Puzzle, Sparkles, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import type { LessonNode } from '../../core/types/domain'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'

export interface LessonPreviewModalProps {
  node: LessonNode | null
  onClose: () => void
}

export function LessonPreviewModal({ node, onClose }: LessonPreviewModalProps) {
  const { t } = useTranslation()

  return (
    <AnimatePresence>
      {node && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lesson-preview-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="w-full max-w-md rounded-3xl border-2 border-border-light bg-canvas-light p-5 dark:border-border-dark dark:bg-canvas-dark"
            style={{ marginBottom: 'var(--safe-bottom)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-duo-green/15 px-2.5 py-1 text-xs font-extrabold tracking-wide text-duo-green uppercase">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('learn.lessonPreview.badge')}
                </span>
                <h2
                  id="lesson-preview-title"
                  className="mt-2 text-xl font-extrabold text-[#3C3C3C] dark:text-white"
                >
                  {t(node.title)}
                </h2>
                <p className="text-sm font-bold text-[#777777] dark:text-[#AFAFAF]">
                  {t(node.subtitle)} ·{' '}
                  {t('learn.lessonPreview.xpLabel', { xp: node.xpReward })}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('learn.lessonPreview.close')}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mb-4 text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
              {t('learn.lessonPreview.description')}
            </p>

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

            <DuoButton variant="green" fullWidth onClick={onClose}>
              {t('learn.lessonPreview.close')}
            </DuoButton>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
