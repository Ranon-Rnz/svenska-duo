import type { ReactNode } from 'react'
import type { CefrLevel } from '../../core/types/domain'
import { BottomNav } from './BottomNav'
import { TopBar } from './TopBar'

export interface MobileShellProps {
  cefr: CefrLevel
  streakDays: number
  dailyXp: number
  dailyGoalXp: number
  children: ReactNode
}

export function MobileShell({
  cefr,
  streakDays,
  dailyXp,
  dailyGoalXp,
  children,
}: MobileShellProps) {
  return (
    <div className="min-h-dvh w-full bg-canvas-light text-[#3C3C3C] dark:bg-canvas-dark dark:text-white">
      <TopBar
        cefr={cefr}
        streakDays={streakDays}
        dailyXp={dailyXp}
        dailyGoalXp={dailyGoalXp}
      />
      <main
        className="mx-auto w-full max-w-md px-4 pt-3"
        style={{
          paddingBottom: 'calc(88px + var(--safe-bottom))',
          paddingLeft: 'max(16px, var(--safe-left))',
          paddingRight: 'max(16px, var(--safe-right))',
        }}
      >
        {children}
      </main>
      <BottomNav />
    </div>
  )
}
