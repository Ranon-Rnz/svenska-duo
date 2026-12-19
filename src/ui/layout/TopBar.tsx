import { Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CefrLevel } from '../../core/types/domain'
import { SwedishFlagIcon } from '../components/SwedishFlagIcon'
import { cn } from '../utils/cn'

export interface TopBarProps {
  cefr: CefrLevel
  streakDays: number
  dailyXp: number
  dailyGoalXp: number
}

function StreakFlameIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-5 w-5 shrink-0"
      aria-hidden="true"
    >
      <path
        d="M12.6 2.2c.3 2.5-.9 4.5-2.3 6.1-.8-1-1-2.2-.8-3.3C6.8 6.9 5 9.8 5 13.1 5 17.5 8.1 21 12 21s7-3.5 7-7.9c0-4.3-2.6-8.4-6.4-10.9Z"
        fill={active ? '#FF9600' : '#94A3B8'}
      />
      <path
        d="M12 11.2c1.6 1.5 2.7 3.3 2.7 5.1 0 1.9-1.2 3.3-2.7 3.3s-2.7-1.4-2.7-3.3c0-1.4.8-3.1 2.7-5.1Z"
        fill={active ? '#FFD900' : '#CBD5E1'}
      />
    </svg>
  )
}

export function TopBar({ cefr, streakDays, dailyXp, dailyGoalXp }: TopBarProps) {
  const { t } = useTranslation()
  const hasStreak = streakDays > 0

  return (
    <header
      className="sticky top-0 z-30 border-b border-border-light/60 bg-canvas-light/95 backdrop-blur-md dark:border-border-dark/60 dark:bg-canvas-dark/95"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      <div className="mx-auto flex h-11 max-w-md items-center justify-between px-4 select-none">
        {/* Swedish Flag + CEFR Badge */}
        <div className="flex items-center gap-2">
          <SwedishFlagIcon className="h-5 w-7 shrink-0" />
          <span className="rounded-md bg-duo-blue/12 px-2 py-0.5 text-xs font-extrabold tracking-wide text-duo-blue">
            {cefr}
          </span>
        </div>

        {/* Streak Counter */}
        <div className="flex items-center gap-1 rounded-lg px-1.5">
          <StreakFlameIcon active={hasStreak} />
          <span
            className={cn(
              'text-sm font-extrabold tabular-nums',
              hasStreak
                ? 'text-[#FF9600]'
                : 'text-[#8E9BA3] dark:text-[#788892]',
            )}
          >
            {streakDays}
          </span>
        </div>

        {/* Daily XP Pill */}
        <div className="flex min-h-[30px] items-center gap-1.5 rounded-full border border-border-light/80 bg-card-light px-2.5 py-0.5 dark:border-border-dark/80 dark:bg-card-dark">
          <Zap
            className="h-3.5 w-3.5 fill-duo-gold text-duo-gold"
            aria-hidden="true"
          />
          <span className="text-xs font-extrabold tabular-nums text-[#3C3C3C] dark:text-white">
            {t('app.xpProgress', { current: dailyXp, goal: dailyGoalXp })}
          </span>
        </div>
      </div>
    </header>
  )
}
