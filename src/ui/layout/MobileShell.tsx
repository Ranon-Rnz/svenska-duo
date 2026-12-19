import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { CefrLevel } from '../../core/types/domain'
import { cn } from '../utils/cn'
import { BottomNav } from './BottomNav'
import { TopBar } from './TopBar'

const EDGE_DEADZONE_PX = 24
const AXIS_LOCK_THRESHOLD_PX = 8
const AXIS_RATIO = 1.1
const EDGE_RUBBER_DAMPING = 0.22
const SWIPE_COMMIT_RATIO = 0.28
const SWIPE_VELOCITY_THRESHOLD = 0.35
const SYNTHETIC_SWIPE_DISTANCE_PX = 60
const SETTLE_DURATION_MS = 230
const SETTLE_TRANSITION = `transform ${SETTLE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`

export interface MobileShellTab {
  path: string
  label: string
  element: ReactNode
}

export interface MobileShellProps {
  cefr: CefrLevel
  streakDays: number
  dailyXp: number
  dailyGoalXp: number
  tabs: MobileShellTab[]
}

interface GestureState {
  x: number
  y: number
  startTime: number
  blocked: boolean
  axis: 'x' | 'y' | null
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function MobileShell({
  cefr,
  streakDays,
  dailyXp,
  dailyGoalXp,
  tabs,
}: MobileShellProps) {
  const location = useLocation()
  const navigate = useNavigate()

  const rawTabIndex = tabs.findIndex((t) => t.path === location.pathname)
  const activeTabIndex = rawTabIndex >= 0 ? rawTabIndex : 0

  const [mountedIndices, setMountedIndices] = useState<Set<number>>(
    () => new Set([activeTabIndex]),
  )
  const [hasMounted, setHasMounted] = useState(false)

  useEffect(() => {
    setHasMounted(true)
  }, [])

  useEffect(() => {
    setMountedIndices((prev) => {
      if (prev.has(activeTabIndex)) return prev
      const next = new Set(prev)
      next.add(activeTabIndex)
      return next
    })
  }, [activeTabIndex])

  const mainRef = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const gestureRef = useRef<GestureState | null>(null)
  const settleTimerRef = useRef<number | null>(null)

  const activeIndexRef = useRef(activeTabIndex)
  activeIndexRef.current = activeTabIndex
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate

  useEffect(() => {
    const mainEl = mainRef.current
    if (!mainEl) return

    const clearSettleTimer = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
    }

    const settleToIndex = (targetIdx: number) => {
      const track = trackRef.current
      if (!track) return
      clearSettleTimer()
      const reduced = prefersReducedMotion()
      track.style.transition = reduced ? 'none' : SETTLE_TRANSITION
      track.style.transform = `translate3d(-${targetIdx * 25}%, 0, 0)`
      settleTimerRef.current = window.setTimeout(() => {
        if (trackRef.current && !gestureRef.current) {
          trackRef.current.style.transition = ''
        }
        settleTimerRef.current = null
      }, reduced ? 20 : SETTLE_DURATION_MS + 20)
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || activeIndexRef.current < 0) {
        gestureRef.current = null
        return
      }
      const touch = e.touches[0]
      const viewportWidth = window.innerWidth || 390
      const nearEdge =
        touch.clientX < EDGE_DEADZONE_PX ||
        touch.clientX > viewportWidth - EDGE_DEADZONE_PX
      const modalOpen = Boolean(document.querySelector('dialog[open]'))
      const target = e.target as HTMLElement | null
      const insideInteractive = Boolean(
        target?.closest('input, textarea, select, [data-no-tab-swipe="true"]'),
      )
      gestureRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        startTime: performance.now(),
        blocked: nearEdge || modalOpen || insideInteractive,
        axis: null,
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      const gesture = gestureRef.current
      if (!gesture || gesture.blocked || e.touches.length !== 1) return

      const touch = e.touches[0]
      const dx = touch.clientX - gesture.x
      const dy = touch.clientY - gesture.y

      if (gesture.axis === null) {
        if (
          Math.abs(dx) <= AXIS_LOCK_THRESHOLD_PX &&
          Math.abs(dy) <= AXIS_LOCK_THRESHOLD_PX
        ) {
          return
        }
        if (Math.abs(dy) > Math.abs(dx) * AXIS_RATIO) {
          gesture.axis = 'y'
          return
        }
        if (Math.abs(dx) >= Math.abs(dy) * AXIS_RATIO) {
          gesture.axis = 'x'
        } else {
          return
        }
      }

      if (gesture.axis === 'x') {
        e.preventDefault()
        const track = trackRef.current
        if (!track) return
        clearSettleTimer()
        const idx = activeIndexRef.current
        const lastIdx = tabsRef.current.length - 1
        const atOuterEdge = (idx === 0 && dx > 0) || (idx === lastIdx && dx < 0)
        const dampedDx = atOuterEdge ? dx * EDGE_RUBBER_DAMPING : dx
        track.style.transition = 'none'
        track.style.transform = `translate3d(calc(-${idx * 25}% + ${dampedDx}px), 0, 0)`
      }
    }

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const gesture = gestureRef.current
      gestureRef.current = null
      if (!gesture || gesture.blocked) return

      const idx = activeIndexRef.current
      const currentTabs = tabsRef.current
      const touch = e.changedTouches[0]

      if (!touch) {
        if (gesture.axis === 'x') settleToIndex(idx)
        return
      }

      const dx = touch.clientX - gesture.x
      const dy = touch.clientY - gesture.y

      if (e.type === 'touchend' && gesture.axis === null) {
        if (
          Math.abs(dx) >= SYNTHETIC_SWIPE_DISTANCE_PX &&
          Math.abs(dx) > Math.abs(dy) * 1.4
        ) {
          const nextIdx = dx < 0 ? idx + 1 : idx - 1
          if (nextIdx >= 0 && nextIdx < currentTabs.length) {
            settleToIndex(nextIdx)
            navigateRef.current(currentTabs[nextIdx].path, { replace: true })
          }
        }
        return
      }

      if (gesture.axis === 'x') {
        const width = mainEl.clientWidth || window.innerWidth || 390
        const dt = Math.max(1, performance.now() - gesture.startTime)
        const velocity = Math.abs(dx / dt)
        let nextIdx = idx
        if (
          e.type === 'touchend' &&
          (Math.abs(dx) > width * SWIPE_COMMIT_RATIO ||
            velocity > SWIPE_VELOCITY_THRESHOLD)
        ) {
          const candidate = dx < 0 ? idx + 1 : idx - 1
          if (candidate >= 0 && candidate < currentTabs.length) {
            nextIdx = candidate
          }
        }
        settleToIndex(nextIdx)
        if (nextIdx !== idx) {
          navigateRef.current(currentTabs[nextIdx].path, { replace: true })
        }
      }
    }

    mainEl.addEventListener('touchstart', onTouchStart, { passive: true })
    mainEl.addEventListener('touchmove', onTouchMove, { passive: false })
    mainEl.addEventListener('touchend', onTouchEndOrCancel, { passive: true })
    mainEl.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true })

    return () => {
      clearSettleTimer()
      mainEl.removeEventListener('touchstart', onTouchStart)
      mainEl.removeEventListener('touchmove', onTouchMove)
      mainEl.removeEventListener('touchend', onTouchEndOrCancel)
      mainEl.removeEventListener('touchcancel', onTouchEndOrCancel)
    }
  }, [])

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas-light text-[#3C3C3C] dark:bg-canvas-dark dark:text-white">
      <TopBar
        cefr={cefr}
        streakDays={streakDays}
        dailyXp={dailyXp}
        dailyGoalXp={dailyGoalXp}
      />
      <main
        ref={mainRef}
        className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col overflow-x-hidden"
      >
        <div
          ref={trackRef}
          className={cn(
            'flex h-full w-[400%] flex-1 will-change-transform',
            hasMounted &&
              'transition-transform duration-[230ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          )}
          style={{
            transform: `translate3d(-${activeTabIndex * 25}%, 0, 0)`,
          }}
        >
          {tabs.map((tab, i) => {
            const isActive = i === activeTabIndex
            const shouldMount =
              mountedIndices.has(i) || Math.abs(i - activeTabIndex) <= 1

            return (
              <div
                key={tab.path}
                data-tab-panel={tab.path}
                aria-hidden={!isActive ? true : undefined}
                inert={!isActive}
                className={cn(
                  'h-full w-1/4 shrink-0 overflow-y-auto overscroll-y-contain px-4 pt-3',
                  !isActive && 'pointer-events-none',
                )}
                style={{
                  paddingBottom: 'calc(88px + var(--safe-bottom))',
                  paddingLeft: 'max(16px, var(--safe-left))',
                  paddingRight: 'max(16px, var(--safe-right))',
                }}
              >
                {shouldMount ? tab.element : null}
              </div>
            )
          })}
        </div>
      </main>
      <BottomNav />
    </div>
  )
}
