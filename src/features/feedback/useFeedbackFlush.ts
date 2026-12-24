import { useEffect } from 'react'
import { feedbackService } from '../../data/feedback/feedbackService'

/** Sends feedback written offline: on start and whenever the network returns. */
export function useFeedbackFlush(): void {
  useEffect(() => {
    const flush = () => void feedbackService.flush()
    flush()
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
  }, [])
}
