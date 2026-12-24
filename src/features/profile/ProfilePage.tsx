import {
  BookCheck,
  Cloud,
  CloudOff,
  Compass,
  Download,
  Flame,
  Globe,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Upload,
  UserPlus,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { updateDailyGoalXp } from '../../core/fsrs'
import type { HeatmapDay, UserStats } from '../../core/types/domain'
import { useAppStore } from '../../data/stores/useAppStore'
import {
  exportProgressJson,
  importProgressJson,
} from '../../data/sync/backupService'
import {
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  syncNow,
  useCloudSyncState,
} from '../../data/sync/syncService'
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { ProgressBar } from '../../ui/components/ProgressBar'
import { SwedishFlagIcon } from '../../ui/components/SwedishFlagIcon'
import { cn } from '../../ui/utils/cn'
import { FeedbackCard } from '../feedback/FeedbackCard'

export interface ProfilePageProps {
  stats: UserStats
}

const DAILY_XP_GOALS = [20, 30, 50, 100] as const

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-border-light dark:bg-border-dark/70',
  1: 'bg-duo-green/35',
  2: 'bg-duo-green/55',
  3: 'bg-duo-green/80',
  4: 'bg-duo-green',
}

export function ProfilePage({ stats }: ProfilePageProps) {
  const { t, i18n } = useTranslation()
  const theme = useAppStore((s) => s.theme)
  const setTheme = useAppStore((s) => s.setTheme)
  const sfxEnabled = useAppStore((s) => s.sfxEnabled)
  const setSfxEnabled = useAppStore((s) => s.setSfxEnabled)
  const exploreMode = useAppStore((s) => s.exploreMode)
  const setExploreMode = useAppStore((s) => s.setExploreMode)
  const language = useAppStore((s) => s.language)
  const setLanguage = useAppStore((s) => s.setLanguage)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const cloudSync = useCloudSyncState()
  const [cloudEmail, setCloudEmail] = useState('')
  const [cloudPassword, setCloudPassword] = useState('')
  const [cloudNotice, setCloudNotice] = useState<{
    kind: 'success' | 'error' | 'info'
    text: string
  } | null>(null)
  const [cloudBusy, setCloudBusy] = useState(false)
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [selectedDay, setSelectedDay] = useState<HeatmapDay | null>(() => {
    return stats.heatmap.length > 0
      ? stats.heatmap[stats.heatmap.length - 1]
      : null
  })

  const activeSelectedDay =
    selectedDay ??
    (stats.heatmap.length > 0 ? stats.heatmap[stats.heatmap.length - 1] : null)

  const handleLanguageChange = (nextLang: 'en' | 'ru') => {
    setLanguage(nextLang)
    void i18n.changeLanguage(nextLang)
  }

  const formatLastSynced = (iso: string | null) => {
    if (!iso) return t('profile.cloudSync.neverSynced')
    const parsed = new Date(iso)
    if (Number.isNaN(parsed.getTime())) return t('profile.cloudSync.neverSynced')
    return new Intl.DateTimeFormat(i18n.language === 'ru' ? 'ru-RU' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(parsed)
  }

  const handleCloudSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cloudEmail.trim() || !cloudPassword) {
      setCloudNotice({
        kind: 'error',
        text: t('profile.cloudSync.missingCredentials'),
      })
      return
    }
    setCloudBusy(true)
    setCloudNotice(null)
    try {
      const res = await signInWithEmail(cloudEmail, cloudPassword)
      if (!res.ok) {
        setCloudNotice({
          kind: 'error',
          text: res.error ?? t('profile.cloudSync.statusError'),
        })
      } else {
        setCloudPassword('')
        setCloudNotice({
          kind: 'success',
          text: t('profile.cloudSync.syncSuccess'),
        })
      }
    } finally {
      setCloudBusy(false)
    }
  }

  const handleCloudSignUp = async () => {
    if (!cloudEmail.trim() || cloudPassword.length < 6) {
      setCloudNotice({
        kind: 'error',
        text: t('profile.cloudSync.passwordMinLength'),
      })
      return
    }
    setCloudBusy(true)
    setCloudNotice(null)
    try {
      const res = await signUpWithEmail(cloudEmail, cloudPassword)
      if (!res.ok) {
        setCloudNotice({
          kind: 'error',
          text: res.error ?? t('profile.cloudSync.statusError'),
        })
      } else if (res.needsConfirmation) {
        setCloudPassword('')
        setCloudNotice({
          kind: 'info',
          text: t('profile.cloudSync.confirmEmailNotice'),
        })
      } else {
        setCloudPassword('')
        setCloudNotice({
          kind: 'success',
          text: t('profile.cloudSync.syncSuccess'),
        })
      }
    } finally {
      setCloudBusy(false)
    }
  }

  const handleCloudSyncNow = async () => {
    setCloudBusy(true)
    setCloudNotice(null)
    try {
      const ok = await syncNow()
      if (ok) {
        setCloudNotice({
          kind: 'success',
          text: t('profile.cloudSync.syncSuccess'),
        })
      } else if (cloudSync.errorMessage) {
        setCloudNotice({
          kind: 'error',
          text: cloudSync.errorMessage,
        })
      }
    } finally {
      setCloudBusy(false)
    }
  }

  const handleCloudSignOut = async () => {
    setCloudBusy(true)
    setCloudNotice(null)
    try {
      await signOutCloud()
      setCloudPassword('')
    } finally {
      setCloudBusy(false)
    }
  }

  const handleExport = async () => {
    setBusy(true)
    try {
      const result = await exportProgressJson()
      setBackupNotice({
        kind: 'success',
        text: t('profile.exportSuccess', {
          filename: result.filename,
          cards: result.cardCount,
          reviews: result.reviewCount,
        }),
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setBackupNotice({
        kind: 'error',
        text: t('profile.backupError', { message }),
      })
    } finally {
      setBusy(false)
    }
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const result = await importProgressJson(file)
      setBackupNotice({
        kind: 'success',
        text: t('profile.importSuccess', {
          cards: result.cardCount,
          reviews: result.reviewCount,
          xp: result.totalXp,
        }),
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setBackupNotice({
        kind: 'error',
        text: t('profile.backupError', { message }),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Personal Stats Header */}
      <DuoCard elevated className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#3C3C3C] dark:text-white">
              {t('profile.title')}
            </h1>
            <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t('profile.subtitle')}
            </p>
            <span className="mt-2 inline-block rounded-lg bg-duo-blue/15 px-2.5 py-1 text-xs font-extrabold text-duo-blue">
              {t('profile.cefrTag')}
            </span>
          </div>
          <SwedishFlagIcon className="h-10 w-14 shrink-0" />
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <Flame
              className="mx-auto mb-1 h-5 w-5 fill-duo-gold text-duo-gold"
              aria-hidden="true"
            />
            <p className="text-lg font-extrabold tabular-nums">
              {stats.streakDays}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('profile.streakLabel')}
            </p>
          </div>

          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <Zap
              className="mx-auto mb-1 h-5 w-5 fill-duo-blue text-duo-blue"
              aria-hidden="true"
            />
            <p className="text-lg font-extrabold tabular-nums">
              {stats.totalXp}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('profile.totalXpLabel')}
            </p>
          </div>

          <div className="rounded-xl bg-canvas-light p-2.5 dark:bg-canvas-dark">
            <BookCheck
              className="mx-auto mb-1 h-5 w-5 text-duo-green"
              aria-hidden="true"
            />
            <p className="text-lg font-extrabold tabular-nums">
              {stats.wordsLearned}
            </p>
            <p className="text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
              {t('profile.wordsLearnedLabel')}
            </p>
          </div>
        </div>

        <p className="text-center text-xs font-bold text-[#777777] dark:text-[#AFAFAF]">
          {t('profile.wordsMasteredLine', {
            mastered: stats.wordsMastered ?? 0,
            learned: stats.wordsLearned,
          })}
        </p>
      </DuoCard>

      {/* Daily XP Goal + Selector */}
      <DuoCard className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
            {t('profile.dailyGoalTitle')}
          </h2>
          <span className="text-xs font-extrabold tabular-nums text-duo-gold">
            {t('profile.dailyGoalProgress', {
              current: stats.dailyXp,
              goal: stats.dailyGoalXp,
            })}
          </span>
        </div>
        <ProgressBar
          value={stats.dailyXp}
          max={stats.dailyGoalXp}
          tone="gold"
          label={t('profile.dailyGoalTitle')}
        />
        <div
          className="grid grid-cols-4 gap-2 pt-1"
          role="group"
          aria-label={t('profile.dailyGoalSelectLabel')}
        >
          {DAILY_XP_GOALS.map((goal) => {
            const active = stats.dailyGoalXp === goal
            return (
              <DuoButton
                key={goal}
                variant={active ? 'gold' : 'neutral'}
                size="sm"
                aria-pressed={active}
                onClick={() => void updateDailyGoalXp(goal)}
                className="px-2 text-xs"
              >
                {goal} XP
              </DuoButton>
            )
          })}
        </div>
      </DuoCard>

      {/* Interactive 7-Week Activity Heatmap */}
      <DuoCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
              {t('profile.heatmapTitle')}
            </h2>
            <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t('profile.heatmapSubtitle')}
            </p>
          </div>
          {activeSelectedDay && (
            <span
              role="status"
              data-testid="heatmap-tooltip"
              className="shrink-0 rounded-lg border border-duo-green/40 bg-duo-green/10 px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-duo-green"
            >
              {t('profile.heatmapSelectedDay', {
                date: activeSelectedDay.date,
                xp: activeSelectedDay.xp,
              })}
            </span>
          )}
        </div>

        <div
          className="grid grid-flow-col grid-rows-7 gap-1.5"
          role="grid"
          aria-label={t('profile.heatmapTitle')}
        >
          {stats.heatmap.map((day) => {
            const isSelected = activeSelectedDay?.date === day.date
            return (
              <div
                key={day.date}
                role="gridcell"
                tabIndex={0}
                aria-selected={isSelected}
                aria-label={t('profile.heatmapSelectedDay', {
                  date: day.date,
                  xp: day.xp,
                })}
                title={`${day.date}: ${day.xp} XP`}
                onClick={() => setSelectedDay(day)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSelectedDay(day)
                  }
                }}
                className={cn(
                  'h-4 w-full cursor-pointer rounded-sm transition-transform focus:outline-2 focus:outline-duo-blue',
                  HEATMAP_COLORS[day.level],
                  isSelected && 'ring-2 ring-duo-blue ring-offset-1 dark:ring-offset-card-dark',
                )}
              />
            )
          })}
        </div>

        <div className="flex items-center justify-end gap-1.5 text-[11px] font-bold text-[#777777] dark:text-[#AFAFAF]">
          <span>{t('profile.less')}</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={cn('h-3 w-3 rounded-sm', HEATMAP_COLORS[lvl])}
            />
          ))}
          <span>{t('profile.more')}</span>
        </div>
      </DuoCard>

      {/* Explore / Preview Mode Toggle */}
      <DuoCard className="space-y-3">
        <div className="flex items-start gap-2.5">
          <Compass
            className="mt-0.5 h-5 w-5 shrink-0 text-duo-purple"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
              {t('profile.exploreTitle')}
            </h2>
            <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t('profile.exploreDesc')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <DuoButton
            variant={exploreMode ? 'purple' : 'neutral'}
            size="sm"
            onClick={() => setExploreMode(true)}
            aria-pressed={exploreMode}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.exploreOn')}</span>
          </DuoButton>
          <DuoButton
            variant={!exploreMode ? 'blue' : 'neutral'}
            size="sm"
            onClick={() => setExploreMode(false)}
            aria-pressed={!exploreMode}
          >
            <span>{t('profile.exploreOff')}</span>
          </DuoButton>
        </div>
      </DuoCard>

      {/* Dark / Light Theme Toggle */}
      <DuoCard className="space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
            {t('profile.appearanceTitle')}
          </h2>
          <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
            {t('profile.appearanceDesc')}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <DuoButton
            variant={theme === 'dark' ? 'blue' : 'neutral'}
            size="sm"
            onClick={() => setTheme('dark')}
            aria-pressed={theme === 'dark'}
          >
            <Moon className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.darkMode')}</span>
          </DuoButton>
          <DuoButton
            variant={theme === 'light' ? 'blue' : 'neutral'}
            size="sm"
            onClick={() => setTheme('light')}
            aria-pressed={theme === 'light'}
          >
            <Sun className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.lightMode')}</span>
          </DuoButton>
        </div>
      </DuoCard>

      {/* Sound Effects (SFX) Toggle */}
      <DuoCard className="space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
            {t('profile.sfxTitle')}
          </h2>
          <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
            {t('profile.sfxDesc')}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <DuoButton
            variant={sfxEnabled ? 'green' : 'neutral'}
            size="sm"
            onClick={() => setSfxEnabled(true)}
            aria-pressed={sfxEnabled}
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.sfxOn')}</span>
          </DuoButton>
          <DuoButton
            variant={!sfxEnabled ? 'red' : 'neutral'}
            size="sm"
            onClick={() => setSfxEnabled(false)}
            aria-pressed={!sfxEnabled}
          >
            <VolumeX className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.sfxOff')}</span>
          </DuoButton>
        </div>
      </DuoCard>

      {/* Cloud Sync (Supabase) */}
      <DuoCard className="space-y-3" data-testid="cloud-sync-card">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-start gap-2.5">
            {cloudSync.status === 'unconfigured' || cloudSync.status === 'offline' ? (
              <CloudOff
                className="mt-0.5 h-5 w-5 shrink-0 text-[#777777] dark:text-[#AFAFAF]"
                aria-hidden="true"
              />
            ) : (
              <Cloud
                className={cn(
                  'mt-0.5 h-5 w-5 shrink-0',
                  cloudSync.status === 'error'
                    ? 'text-duo-red'
                    : cloudSync.userEmail
                      ? 'text-duo-green'
                      : 'text-duo-blue',
                )}
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                {t('profile.cloudSync.title')}
              </h2>
              <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                {cloudSync.configured
                  ? t('profile.cloudSync.desc')
                  : t('profile.cloudSync.unconfiguredDesc')}
              </p>
            </div>
          </div>
          <span
            data-testid="cloud-sync-badge"
            className={cn(
              'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold',
              cloudSync.status === 'unconfigured' &&
                'bg-border-light text-[#555555] dark:bg-border-dark dark:text-[#CFCFCF]',
              cloudSync.status === 'signed_out' &&
                'bg-duo-blue/15 text-duo-blue',
              cloudSync.status === 'idle' &&
                'bg-duo-green/15 text-duo-green',
              cloudSync.status === 'syncing' &&
                'bg-duo-gold/20 text-[#9A6E00] dark:text-duo-gold',
              cloudSync.status === 'offline' &&
                'bg-duo-gold/15 text-[#9A6E00] dark:text-duo-gold',
              cloudSync.status === 'error' &&
                'bg-duo-red/15 text-duo-red',
            )}
          >
            {cloudSync.status === 'unconfigured'
              ? t('profile.cloudSync.statusUnconfigured')
              : cloudSync.status === 'signed_out'
                ? t('profile.cloudSync.statusSignedOut')
                : cloudSync.status === 'syncing'
                  ? t('profile.cloudSync.statusSyncing')
                  : cloudSync.status === 'offline'
                    ? t('profile.cloudSync.statusOffline')
                    : cloudSync.status === 'error'
                      ? t('profile.cloudSync.statusError')
                      : t('profile.cloudSync.statusOnline')}
          </span>
        </div>

        {cloudSync.configured && !cloudSync.userEmail && (
          <form onSubmit={(e) => void handleCloudSignIn(e)} className="space-y-2.5">
            <div className="space-y-2">
              <label className="block">
                <span className="sr-only">{t('profile.cloudSync.emailLabel')}</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={cloudEmail}
                  onChange={(e) => setCloudEmail(e.target.value)}
                  placeholder={t('profile.cloudSync.emailPlaceholder')}
                  aria-label={t('profile.cloudSync.emailLabel')}
                  className="min-h-[44px] w-full rounded-xl border-2 border-border-light bg-canvas-light px-3 py-2 text-sm font-bold text-[#3C3C3C] placeholder:text-[#999999] focus:border-duo-blue focus:outline-none dark:border-border-dark dark:bg-canvas-dark dark:text-white"
                />
              </label>
              <label className="block">
                <span className="sr-only">{t('profile.cloudSync.passwordLabel')}</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={cloudPassword}
                  onChange={(e) => setCloudPassword(e.target.value)}
                  placeholder={t('profile.cloudSync.passwordPlaceholder')}
                  aria-label={t('profile.cloudSync.passwordLabel')}
                  className="min-h-[44px] w-full rounded-xl border-2 border-border-light bg-canvas-light px-3 py-2 text-sm font-bold text-[#3C3C3C] placeholder:text-[#999999] focus:border-duo-blue focus:outline-none dark:border-border-dark dark:bg-canvas-dark dark:text-white"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <DuoButton
                type="submit"
                variant="blue"
                size="sm"
                disabled={cloudBusy || cloudSync.status === 'syncing'}
                className="min-w-0 px-2.5 text-xs"
              >
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate leading-tight">
                  {t('profile.cloudSync.signIn')}
                </span>
              </DuoButton>
              <DuoButton
                type="button"
                variant="neutral"
                size="sm"
                disabled={cloudBusy || cloudSync.status === 'syncing'}
                onClick={() => void handleCloudSignUp()}
                className="min-w-0 px-2.5 text-xs"
              >
                <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate leading-tight">
                  {t('profile.cloudSync.signUp')}
                </span>
              </DuoButton>
            </div>
          </form>
        )}

        {cloudSync.configured && cloudSync.userEmail && (
          <div className="space-y-2.5">
            <div className="rounded-xl bg-canvas-light px-3 py-2 text-xs dark:bg-canvas-dark">
              <p className="truncate font-extrabold text-[#3C3C3C] dark:text-white">
                {t('profile.cloudSync.signedInAs', { email: cloudSync.userEmail })}
              </p>
              <p className="mt-0.5 font-semibold text-[#777777] dark:text-[#AFAFAF]">
                {t('profile.cloudSync.lastSyncedLabel', {
                  time: formatLastSynced(cloudSync.lastSyncedAt),
                })}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <DuoButton
                type="button"
                variant="green"
                size="sm"
                disabled={cloudBusy || cloudSync.status === 'syncing'}
                onClick={() => void handleCloudSyncNow()}
                className="min-w-0 px-2.5 text-xs"
              >
                <RefreshCw
                  className={cn(
                    'h-4 w-4 shrink-0',
                    cloudSync.status === 'syncing' && 'animate-spin',
                  )}
                  aria-hidden="true"
                />
                <span className="truncate leading-tight">
                  {t('profile.cloudSync.syncNow')}
                </span>
              </DuoButton>
              <DuoButton
                type="button"
                variant="neutral"
                size="sm"
                disabled={cloudBusy}
                onClick={() => void handleCloudSignOut()}
                className="min-w-0 px-2.5 text-xs"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate leading-tight">
                  {t('profile.cloudSync.signOut')}
                </span>
              </DuoButton>
            </div>
          </div>
        )}

        {(cloudNotice || cloudSync.errorMessage || cloudSync.awaitingEmailConfirm) && (
          <p
            role="status"
            className={cn(
              'rounded-xl border px-3 py-2 text-xs font-bold',
              cloudNotice?.kind === 'error' || (!cloudNotice && cloudSync.errorMessage)
                ? 'border-duo-red/40 bg-duo-red/10 text-duo-red'
                : cloudNotice?.kind === 'info' || cloudSync.awaitingEmailConfirm
                  ? 'border-duo-blue/40 bg-duo-blue/10 text-duo-blue'
                  : 'border-duo-green/40 bg-duo-green/10 text-duo-green',
            )}
          >
            {cloudNotice?.text ??
              cloudSync.errorMessage ??
              t('profile.cloudSync.confirmEmailNotice')}
          </p>
        )}
      </DuoCard>

      {/* Export / Import JSON Progress */}
      <DuoCard className="space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
            {t('profile.backupTitle')}
          </h2>
          <p className="text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
            {t('profile.backupDesc')}
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label={t('profile.importJson')}
          onChange={(e) => void handleImportFile(e)}
          className="sr-only"
        />
        <div className="grid grid-cols-2 gap-2.5">
          <DuoButton
            variant="neutral"
            size="sm"
            disabled={busy}
            onClick={() => void handleExport()}
            className="min-w-0 px-2.5 text-xs"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate leading-tight">
              {t('profile.exportJson')}
            </span>
          </DuoButton>
          <DuoButton
            variant="neutral"
            size="sm"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="min-w-0 px-2.5 text-xs"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate leading-tight">
              {t('profile.importJson')}
            </span>
          </DuoButton>
        </div>
        {backupNotice && (
          <p
            role="status"
            className={cn(
              'rounded-xl border px-3 py-2 text-xs font-bold',
              backupNotice.kind === 'error'
                ? 'border-duo-red/40 bg-duo-red/10 text-duo-red'
                : 'border-duo-green/40 bg-duo-green/10 text-duo-green',
            )}
          >
            {backupNotice.text}
          </p>
        )}
      </DuoCard>

      {/* App Language Switcher (EN / RU) */}
      <DuoCard className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-duo-purple" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-[#3C3C3C] dark:text-white">
            {t('profile.languageTitle')}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <DuoButton
            variant={language === 'en' ? 'green' : 'neutral'}
            size="sm"
            aria-pressed={language === 'en'}
            onClick={() => handleLanguageChange('en')}
          >
            <span>{t('profile.langEnglish')}</span>
          </DuoButton>
          <DuoButton
            variant={language === 'ru' ? 'green' : 'neutral'}
            size="sm"
            aria-pressed={language === 'ru'}
            onClick={() => handleLanguageChange('ru')}
          >
            <span>{t('profile.langRussian')}</span>
          </DuoButton>
        </div>
      </DuoCard>

      <FeedbackCard />
    </div>
  )
}
