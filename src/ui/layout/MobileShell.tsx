import { motion } from 'framer-motion'
import { useRef, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { CefrLevel } from '../../core/types/domain'
import { BottomNav } from './BottomNav'
import { TopBar } from './TopBar'

const TAB_ROUTES = ['/', '/review', '/words', '/profile'] as const
const EDGE_DEADZONE_PX = 24
const MIN_SWIPE_DISTANCE_PX = 60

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
  const location = useLocation()
  const navigate = useNavigate()
  const touchStartRef = useRef<{
    x: number
    y: number
    blocked: boolean
  } | null>(null)
  const slideDirectionRef = useRef<number>(0)

  const currentTabIndex = TAB_ROUTES.indexOf(
    location.pathname as (typeof TAB_ROUTES)[number],
  )

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1 || currentTabIndex < 0) {
      touchStartRef.current = null
      return
    }
    const touch = e.touches[0]
    const viewportWidth = window.innerWidth || 390
    const nearEdge =
      touch.clientX < EDGE_DEADZONE_PX ||
      touch.clientX > viewportWidth - EDGE_DEADZONE_PX
    const modalOpen = Boolean(document.querySelector('dialog[open]'))
    const target = e.target as HTMLElement | null
    const insideInput = Boolean(
      target?.closest('input, textarea, select, [data-no-tab-swipe="true"]'),
    )
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      blocked: nearEdge || modalOpen || insideInput,
    }
  }

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || start.blocked || e.changedTouches.length !== 1) return
    if (currentTabIndex < 0) return

    const touch = e.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < MIN_SWIPE_DISTANCE_PX) return
    if (Math.abs(dx) <= Math.abs(dy) * 1.4) return

    const nextIndex = dx < 0 ? currentTabIndex + 1 : currentTabIndex - 1
    if (nextIndex < 0 || nextIndex >= TAB_ROUTES.length) return

    slideDirectionRef.current = dx < 0 ? 1 : -1
    navigate(TAB_ROUTES[nextIndex])
  }

  return (
    <div className="min-h-dvh w-full bg-canvas-light text-[#3C3C3C] dark:bg-canvas-dark dark:text-white">
      <TopBar
        cefr={cefr}
        streakDays={streakDays}
        dailyXp={dailyXp}
        dailyGoalXp={dailyGoalXp}
      />
      <main
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="mx-auto w-full max-w-md overflow-x-clip px-4 pt-3"
        style={{
          paddingBottom: 'calc(88px + var(--safe-bottom))',
          paddingLeft: 'max(16px, var(--safe-left))',
          paddingRight: 'max(16px, var(--safe-right))',
        }}
      >
        <motion.div
          key={location.pathname}
          initial={
            slideDirectionRef.current === 0
              ? { opacity: 0.96 }
              : { opacity: 0.65, x: slideDirectionRef.current * 28 }
          }
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </main>
      <BottomNav />
    </div>
  )
}
