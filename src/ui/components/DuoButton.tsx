import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { triggerSelectionHaptic } from '../../core/haptics/hapticsService'
import { useAppStore } from '../../data/stores/useAppStore'
import { cn } from '../utils/cn'

export type DuoButtonVariant =
  | 'green'
  | 'blue'
  | 'gold'
  | 'red'
  | 'purple'
  | 'neutral'
  | 'ghost'

export interface DuoButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: DuoButtonVariant
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
  withHaptic?: boolean
  children: ReactNode
}

const VARIANT_CLASSES: Record<DuoButtonVariant, string> = {
  green:
    'bg-duo-green text-white border-b-4 border-duo-green-lip hover:brightness-105',
  blue:
    'bg-duo-blue text-white border-b-4 border-duo-blue-lip hover:brightness-105',
  gold:
    'bg-duo-gold text-[#1F2428] border-b-4 border-duo-gold-lip hover:brightness-105',
  red:
    'bg-duo-red text-white border-b-4 border-duo-red-lip hover:brightness-105',
  purple:
    'bg-duo-purple text-[#1F1726] border-b-4 border-duo-purple-lip hover:brightness-105',
  neutral:
    'bg-card-light text-[#3C3C3C] border-2 border-border-light border-b-4 dark:bg-card-dark dark:text-white dark:border-border-dark',
  ghost:
    'bg-transparent text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/5 border-b-4 border-transparent',
}

const SIZE_CLASSES: Record<NonNullable<DuoButtonProps['size']>, string> = {
  sm: 'min-h-[44px] px-3.5 py-2 text-sm rounded-xl',
  md: 'min-h-[48px] px-5 py-2.5 text-base rounded-2xl',
  lg: 'min-h-[54px] px-6 py-3 text-base rounded-2xl',
}

export function DuoButton({
  variant = 'green',
  size = 'md',
  fullWidth = false,
  withHaptic = false,
  className,
  onClick,
  disabled,
  type = 'button',
  children,
  ...props
}: DuoButtonProps) {
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled && withHaptic && hapticsEnabled) {
      void triggerSelectionHaptic()
    }
    onClick?.(event)
  }

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-extrabold tracking-wide uppercase select-none transition-all duration-100',
        'active:translate-y-[3px] active:border-b-0 active:mb-[3px]',
        'disabled:opacity-50 disabled:pointer-events-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-duo-blue',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
