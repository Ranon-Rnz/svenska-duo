import { MessageSquare } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP_VERSION } from '../../core/appVersion'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { FeedbackModal } from './FeedbackModal'

const PROFILE_CONTEXT = { screen: 'profile' }

export function FeedbackCard() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <DuoCard className="space-y-3" data-testid="feedback-card">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-duo-blue" aria-hidden="true" />
        <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
          {t('feedback.title')}
        </h2>
      </div>
      <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
        {t('feedback.cardBody')}
      </p>
      <DuoButton variant="blue" size="sm" fullWidth onClick={() => setOpen(true)}>
        {t('feedback.cardCta')}
      </DuoButton>
      <p className="text-center text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
        SvenskaDuo {APP_VERSION}
      </p>
      <FeedbackModal open={open} context={PROFILE_CONTEXT} onClose={() => setOpen(false)} />
    </DuoCard>
  )
}
