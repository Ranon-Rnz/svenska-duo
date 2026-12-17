import {
  BookCheck,
  Compass,
  Download,
  Flame,
  Globe,
  Moon,
  Sun,
  Upload,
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
import { DuoButton } from '../../ui/components/DuoButton'
import { DuoCard } from '../../ui/components/DuoCard'
import { ProgressBar } from '../../ui/components/ProgressBar'
import { SwedishFlagIcon } from '../../ui/components/SwedishFlagIcon'
import { cn } from '../../ui/utils/cn'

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
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.exportJson')}</span>
          </DuoButton>
          <DuoButton
            variant="neutral"
            size="sm"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.importJson')}</span>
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
    </div>
  )
}
