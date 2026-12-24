import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useBackButtonHandler } from '../hooks/useAndroidBackButton'

export interface BottomSheetProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

// Portalled content still bubbles through React: keep swipes and shortcuts of the page out.
const stopBubbling = (e: SyntheticEvent) => e.stopPropagation()

export function BottomSheet({ open, title, onClose, children }: BottomSheetProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedBackdropRef = useRef(false)

  useBackButtonHandler(() => {
    onClose()
    return true
  }, open)

  useEffect(() => {
    if (open) dialogRef.current?.showModal()
  }, [open])

  if (!open) return null

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={stopBubbling}
      onPointerDown={(e) => {
        e.stopPropagation()
        pressedBackdropRef.current = e.target === dialogRef.current
      }}
      onPointerMove={stopBubbling}
      onPointerUp={(e) => {
        e.stopPropagation()
        if (pressedBackdropRef.current && e.target === dialogRef.current) onClose()
        pressedBackdropRef.current = false
      }}
      className="mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border-2 border-b-0 border-border-light bg-canvas-light p-0 text-[#3C3C3C] shadow-2xl dark:border-border-dark dark:bg-canvas-dark dark:text-white"
    >
      <div
        className="space-y-4 p-5"
        style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-extrabold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
