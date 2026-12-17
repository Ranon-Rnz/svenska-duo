import { cn } from '../utils/cn'

export interface ProgressBarProps {
  value: number
  max: number
  tone?: 'green' | 'blue' | 'gold' | 'red' | 'purple'
  heightClass?: string
  className?: string
  label?: string
}

const TONE_MAP: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  green: 'bg-duo-green',
  blue: 'bg-duo-blue',
  gold: 'bg-duo-gold',
  red: 'bg-duo-red',
  purple: 'bg-duo-purple',
}

export function ProgressBar({
  value,
  max,
  tone = 'green',
  heightClass = 'h-3.5',
  className,
  label,
}: ProgressBarProps) {
  const safeMax = max <= 0 ? 1 : max
  const percent = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)))

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.min(value, safeMax)}
      className={cn(
        'w-full overflow-hidden rounded-full bg-border-light dark:bg-border-dark',
        heightClass,
        className,
      )}
    >
      <div
        className={cn(
          'relative h-full rounded-full transition-all duration-300',
          TONE_MAP[tone],
        )}
        style={{ width: `${percent}%` }}
      >
        {percent > 8 && (
          <span className="pointer-events-none absolute inset-x-2 top-1 h-1 rounded-full bg-white/30" />
        )}
      </div>
    </div>
  )
}
