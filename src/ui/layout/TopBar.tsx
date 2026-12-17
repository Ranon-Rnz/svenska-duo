import { Flame, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CefrLevel } from '../../core/types/domain'
import { SwedishFlagIcon } from '../components/SwedishFlagIcon'

export interface TopBarProps {
  cefr: CefrLevel
  streakDays: number
  dailyXp: number
  dailyGoalXp: number
}

export function TopBar({ cefr, streakDays, dailyXp, dailyGoalXp }: TopBarProps) {
  const { t } = useTranslation()

  return (
    <header
      className="sticky top-0 z-30 border-b-2 border-border-light bg-canvas-light/95 backdrop-blur-md dark:border-border-dark dark:bg-canvas-dark/95"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4 select-none">
        {/* Swedish Flag + CEFR Badge */}
        <div className="flex min-h-[44px] items-center gap-2">
          <SwedishFlagIcon className="h-6 w-8 shrink-0" />
          <span className="rounded-lg border border-duo-blue/40 bg-duo-blue/15 px-2 py-0.5 text-xs font-extrabold tracking-wide text-duo-blue">
            {cefr}
          </span>
        </div>

        {/* Streak Counter */}
        <div className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2">
          <Flame
            className="h-5 w-5 fill-duo-gold text-duo-gold"
            aria-hidden="true"
          />
          <span className="text-sm font-extrabold tabular-nums text-duo-gold">
            {streakDays}
          </span>
        </div>

        {/* Daily XP Pill */}
        <div className="flex min-h-[36px] items-center gap-1.5 rounded-full border-2 border-border-light bg-card-light px-3 py-1 dark:border-border-dark dark:bg-card-dark">
          <Zap
            className="h-4 w-4 fill-duo-gold text-duo-gold"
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
