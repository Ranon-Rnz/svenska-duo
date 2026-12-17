import { BookOpen, Compass, Layers, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { triggerLightHaptic } from '../../core/haptics/hapticsService'
import { useAppStore } from '../../data/stores/useAppStore'
import { cn } from '../utils/cn'

const NAV_ITEMS = [
  { to: '/', labelKey: 'nav.learn', icon: Compass },
  { to: '/review', labelKey: 'nav.review', icon: Layers },
  { to: '/words', labelKey: 'nav.words', icon: BookOpen },
  { to: '/profile', labelKey: 'nav.profile', icon: User },
] as const

export function BottomNav() {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-border-light bg-canvas-light/95 backdrop-blur-md dark:border-border-dark dark:bg-canvas-dark/95"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
    >
      <div className="mx-auto grid h-[68px] max-w-md grid-cols-4 gap-1 px-2 py-1.5 select-none">
        {NAV_ITEMS.map(({ to, labelKey, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={() => {
              if (hapticsEnabled) {
                void triggerLightHaptic()
              }
            }}
            className={({ isActive }) =>
              cn(
                'flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 transition-colors',
                isActive
                  ? 'border-duo-blue/50 bg-duo-blue/15 text-duo-blue'
                  : 'border-transparent text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/5',
              )
            }
          >
            <Icon className="h-5 w-5 stroke-[2.4]" aria-hidden="true" />
            <span className="text-[11px] font-extrabold tracking-wide uppercase">
              {t(labelKey)}
            </span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
