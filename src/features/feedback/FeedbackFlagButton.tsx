import { Flag } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioService } from '../../core/audio/audioService'
import type { FeedbackContext } from '../../data/feedback/feedbackService'
import { FeedbackModal } from './FeedbackModal'

export interface FeedbackFlagButtonProps {
  context: FeedbackContext
  /** Lets timed exercises pause while the form is open. */
  onOpenChange?: (open: boolean) => void
}

/** Flag in the header of an exercise: reports the task that is on screen. */
export function FeedbackFlagButton({ context, onOpenChange }: FeedbackFlagButtonProps) {
  const { t } = useTranslation()
  // The task is captured on tap, so the report never drifts to the next one.
  const [reported, setReported] = useState<FeedbackContext | null>(null)

  return (
    <>
      <button
        type="button"
        onClick={() => {
          audioService.stop()
          setReported(context)
          onOpenChange?.(true)
        }}
        aria-label={t('feedback.reportTask')}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
      >
        <Flag className="h-5 w-5" aria-hidden="true" />
      </button>
      {reported && (
        <FeedbackModal
          open
          context={reported}
          onClose={() => {
            setReported(null)
            onOpenChange?.(false)
          }}
        />
      )}
    </>
  )
}
