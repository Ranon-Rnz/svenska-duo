import { Paperclip } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  feedbackService,
  type FeedbackCategory,
  type FeedbackContext,
  type FeedbackResult,
} from '../../data/feedback/feedbackService'
import { useAppStore } from '../../data/stores/useAppStore'
import { BottomSheet } from '../../ui/components/BottomSheet'
import { ChoiceChips } from '../../ui/components/ChoiceChips'
import { DuoButton } from '../../ui/components/DuoButton'
import { cn } from '../../ui/utils/cn'

export interface FeedbackModalProps {
  open: boolean
  context: FeedbackContext
  onClose: () => void
}

export function FeedbackModal({ open, context, onClose }: FeedbackModalProps) {
  const { t } = useTranslation()
  return (
    <BottomSheet open={open} title={t('feedback.title')} onClose={onClose}>
      <FeedbackForm context={context} onClose={onClose} />
    </BottomSheet>
  )
}

function FeedbackForm({ context, onClose }: Omit<FeedbackModalProps, 'open'>) {
  const { t } = useTranslation()
  const language = useAppStore((s) => s.language)
  const messageId = useId()
  const [category, setCategory] = useState<FeedbackCategory>(
    context.taskText ? 'swedish_error' : 'suggestion',
  )
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<FeedbackResult | null>(null)

  const handleSend = async () => {
    setSending(true)
    try {
      setResult(
        await feedbackService.submit({ category, message, locale: language, context }),
      )
    } finally {
      setSending(false)
    }
  }

  if (result && result !== 'queue_full') {
    return (
      <div className="space-y-4">
        <p
          role="status"
          className={cn(
            'rounded-xl border-2 px-3.5 py-3 text-sm font-bold',
            result === 'sent'
              ? 'border-duo-green/40 bg-duo-green/10'
              : 'border-duo-gold/50 bg-duo-gold/10',
          )}
        >
          {t(`feedback.result.${result}`)}
        </p>
        <DuoButton variant="green" fullWidth onClick={onClose}>
          {t('common.close')}
        </DuoButton>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <ChoiceChips
        label={t('feedback.categoryLabel')}
        options={FEEDBACK_CATEGORIES.map((id) => ({
          id,
          label: t(`feedback.categories.${id}`),
        }))}
        value={category}
        onChange={setCategory}
      />

      {/* Never shows the task itself: it may contain the answer. */}
      {context.taskText && (
        <p className="flex items-center gap-2 rounded-xl border-2 border-border-light bg-card-light px-3.5 py-2.5 text-sm font-bold dark:border-border-dark dark:bg-card-dark">
          <Paperclip className="h-4 w-4 shrink-0 text-duo-blue" aria-hidden="true" />
          <span>{t('feedback.taskAttached')}</span>
        </p>
      )}

      <div className="space-y-2">
        <label
          htmlFor={messageId}
          className="block text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]"
        >
          {t('feedback.messageLabel')}
        </label>
        <textarea
          id={messageId}
          value={message}
          maxLength={FEEDBACK_MESSAGE_MAX}
          rows={4}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t(`feedback.placeholders.${category}`)}
          className="w-full resize-none rounded-2xl border-2 border-border-light bg-card-light px-3.5 py-3 text-base font-semibold placeholder:text-[#8E8E8E] focus:border-duo-blue focus:outline-none dark:border-border-dark dark:bg-card-dark dark:placeholder:text-[#7E9099]"
        />
      </div>

      <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
        {t('feedback.privacy')}
      </p>
      {result === 'queue_full' && (
        <p role="alert" className="text-sm font-bold text-duo-red">
          {t('feedback.result.queue_full')}
        </p>
      )}
      <DuoButton
        variant="green"
        size="lg"
        fullWidth
        disabled={sending || message.trim().length < 3}
        onClick={() => void handleSend()}
      >
        {sending ? t('feedback.sending') : t('feedback.send')}
      </DuoButton>
    </div>
  )
}
