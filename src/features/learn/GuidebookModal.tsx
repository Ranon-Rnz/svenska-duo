import { BookOpen, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'

export interface GuidebookModalProps {
  open: boolean
  onClose: () => void
}

export function GuidebookModal({ open, onClose }: GuidebookModalProps) {
  const { t } = useTranslation()

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guidebook-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="w-full max-w-md rounded-3xl border-2 border-border-light bg-canvas-light p-5 dark:border-border-dark dark:bg-canvas-dark"
            style={{ marginBottom: 'var(--safe-bottom)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-duo-purple/20 text-duo-purple">
                  <BookOpen className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="guidebook-title"
                    className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
                  >
                    {t('learn.guidebookModal.title')}
                  </h2>
                  <p className="text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
                    {t('learn.guidebookModal.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('learn.guidebookModal.close')}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <DuoCard>
                <h3 className="mb-1 text-sm font-extrabold text-duo-purple">
                  {t('learn.guidebookModal.tip1Title')}
                </h3>
                <p className="text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
                  {t('learn.guidebookModal.tip1Body')}
                </p>
              </DuoCard>

              <DuoCard>
                <h3 className="mb-1 text-sm font-extrabold text-duo-blue">
                  {t('learn.guidebookModal.tip2Title')}
                </h3>
                <p className="text-sm leading-relaxed text-[#4B4B4B] dark:text-[#D9E2E6]">
                  {t('learn.guidebookModal.tip2Body')}
                </p>
              </DuoCard>
            </div>

            <div className="mt-5">
              <DuoButton variant="purple" fullWidth onClick={onClose}>
                {t('learn.guidebookModal.close')}
              </DuoButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
