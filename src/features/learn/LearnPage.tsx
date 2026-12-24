import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  Compass,
  Layers,
  Lock,
  Play,
  Star,
  Timer,
  Trophy,
  X,
} from 'lucide-react'
import { motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  getNodeTotalSteps,
  resolveNodeStepsCompleted,
} from '../../core/exercises/exerciseEngine'
import type {
  CourseUnit,
  LessonNode,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
  UnitAccentColor,
} from '../../core/types/domain'
import { CURRICULUM_SECTION_SLOTS } from '../../data/curriculum/curriculumRegistry'
import { useAppStore, type ActiveSectionId } from '../../data/stores/useAppStore'
import { DuoCard } from '../../ui/components/DuoCard'
import { useBackButtonHandler } from '../../ui/hooks/useAndroidBackButton'
import { cn } from '../../ui/utils/cn'
import { GuidebookModal } from './GuidebookModal'
import { LessonPreviewModal } from './LessonPreviewModal'

export interface LearnPageProps {
  units: CourseUnit[]
  nodes: LessonNodeSpec[]
  progress: LessonProgress[]
  lexemes: Lexeme[]
}

const BANNER_STYLES: Record<
  UnitAccentColor,
  { banner: string; subtitle: string; button: string; ringHex: string; activeNode: string }
> = {
  green: {
    banner: 'border-duo-green-lip bg-duo-green text-white',
    subtitle: 'text-white/90',
    button: 'border-white/30 bg-white/15 text-white',
    ringHex: '#58CC02',
    activeNode: 'border-duo-green-lip bg-duo-green text-white',
  },
  blue: {
    banner: 'border-duo-blue-lip bg-duo-blue text-white',
    subtitle: 'text-white/90',
    button: 'border-white/30 bg-white/15 text-white',
    ringHex: '#1CB0F6',
    activeNode: 'border-duo-blue-lip bg-duo-blue text-white',
  },
  purple: {
    banner: 'border-duo-purple-lip bg-duo-purple text-[#1F1726]',
    subtitle: 'text-[#1F1726]/85',
    button: 'border-[#1F1726]/25 bg-black/10 text-[#1F1726]',
    ringHex: '#CE82FF',
    activeNode: 'border-duo-purple-lip bg-duo-purple text-[#1F1726]',
  },
  gold: {
    banner: 'border-duo-gold-lip bg-duo-gold text-[#1F2428]',
    subtitle: 'text-[#1F2428]/85',
    button: 'border-[#1F2428]/25 bg-black/10 text-[#1F2428]',
    ringHex: '#FFC800',
    activeNode: 'border-duo-gold-lip bg-duo-gold text-[#1F2428]',
  },
}

export function LearnPage({ units, nodes, progress, lexemes }: LearnPageProps) {
  const { t } = useTranslation()
  const activeSectionId = useAppStore((s) => s.activeSectionId)
  const setActiveSectionId = useAppStore((s) => s.setActiveSectionId)
  const exploreMode = useAppStore((s) => s.exploreMode)

  const [selectedGuideUnit, setSelectedGuideUnit] = useState<CourseUnit | null>(null)
  const [selectedNode, setSelectedNode] = useState<LessonNode | null>(null)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const switcherDialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)

  useBackButtonHandler(() => {
    setSwitcherOpen(false)
    return true
  }, switcherOpen)

  useEffect(() => {
    const dialog = switcherDialogRef.current
    if (!dialog) return
    if (switcherOpen && !dialog.open) {
      dialog.showModal()
    } else if (!switcherOpen && dialog.open) {
      dialog.close()
    }
  }, [switcherOpen])

  const progressMap = useMemo(
    () => new Map(progress.map((row) => [row.nodeId, row])),
    [progress],
  )

  const lexemeMap = useMemo(
    () => new Map(lexemes.map((lex) => [lex.id, lex])),
    [lexemes],
  )

  const wordCountByLevel = useMemo(() => {
    const counts = new Map<string, number>()
    for (const lex of lexemes) counts.set(lex.cefr, (counts.get(lex.cefr) ?? 0) + 1)
    return counts
  }, [lexemes])

  const activeSlot = useMemo(
    () =>
      CURRICULUM_SECTION_SLOTS.find((s) => s.id === activeSectionId) ??
      CURRICULUM_SECTION_SLOTS[1],
    [activeSectionId],
  )

  const visibleUnits = useMemo(
    () =>
      units
        .filter((u) => (u.sectionId || 'sec1') === activeSectionId)
        .sort((a, b) => a.order - b.order),
    [activeSectionId, units],
  )

  const nodesByUnit = useMemo(() => {
    const grouped = new Map<string, LessonNode[]>()
    const sourceNodes =
      nodes.length > 0 ? nodes : visibleUnits.flatMap((u) => u.nodes)

    for (const spec of sourceNodes) {
      const prog = progressMap.get(spec.id)
      const defaultActive =
        spec.id === 'sec1-unit1-node1' || spec.id === 'sec0-unit1-node1'
      const status = prog?.status ?? (defaultActive ? 'active' : 'locked')
      const totalSteps = getNodeTotalSteps(spec.kind)
      const stepsCompleted = resolveNodeStepsCompleted(prog, spec.kind)
      const progressPercent =
        status === 'completed'
          ? 100
          : totalSteps > 0
            ? Math.round((stepsCompleted / totalSteps) * 100)
            : 0
      const list = grouped.get(spec.unitId) ?? []
      list.push({
        ...spec,
        status,
        progressPercent,
        stepsCompleted,
        totalSteps,
      })
      grouped.set(spec.unitId, list)
    }

    for (const list of grouped.values()) {
      list.sort((a, b) => a.order - b.order)
    }
    return grouped
  }, [nodes, progressMap, visibleUnits])

  const selectedNodeLexemes = useMemo(() => {
    if (!selectedNode) return []
    return selectedNode.lexemeIds
      .map((id) => lexemeMap.get(id))
      .filter((lex): lex is Lexeme => Boolean(lex))
  }, [lexemeMap, selectedNode])

  const handleNodeClick = (node: LessonNode) => {
    if (node.status === 'active' || node.status === 'completed' || exploreMode) {
      setSelectedNode(node)
    }
  }

  const isPointerOutsideSwitcher = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = switcherDialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  return (
    <div className="space-y-3 pb-4">
      {/* Compact Course Section Switcher Header */}
      <DuoCard className="flex items-center justify-between gap-2 p-2">
        <button
          type="button"
          onClick={() => {
            setSwitcherOpen(true)
          }}
          aria-label={t('learn.sections.changeSection')}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-xl text-left select-none"
        >
          <span
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-b-2 text-xs font-extrabold uppercase',
              activeSlot.id === 'sec0'
                ? 'border-duo-purple-lip bg-duo-purple text-[#1F1726]'
                : activeSlot.id === 'sec2'
                  ? 'border-duo-blue-lip bg-duo-blue text-white'
                  : 'border-duo-green-lip bg-duo-green text-white',
            )}
          >
            {activeSlot.cefr}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-extrabold text-[#3C3C3C] dark:text-white">
              {t(activeSlot.titleKey)}
            </p>
            <p className="truncate text-[11px] font-semibold text-[#777777] dark:text-[#AFAFAF]">
              {t(activeSlot.subtitleKey, { count: wordCountByLevel.get(activeSlot.cefr) ?? 0 })}
            </p>
          </div>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-[#777777] dark:text-[#AFAFAF]"
            aria-hidden="true"
          />
        </button>

        <div className="flex shrink-0 items-center gap-0.5 rounded-xl border-2 border-border-light bg-canvas-light p-0.5 dark:border-border-dark dark:bg-canvas-dark">
          {(['sec0', 'sec1', 'sec2'] as const).map((secId) => {
            const isSelected = activeSectionId === secId
            return (
              <button
                key={secId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setActiveSectionId(secId)
                }}
                className={cn(
                  'min-h-[44px] min-w-[44px] rounded-lg px-2 text-xs font-extrabold uppercase select-none transition-colors',
                  isSelected
                    ? secId === 'sec0'
                      ? 'bg-duo-purple text-[#1F1726]'
                      : secId === 'sec2'
                        ? 'bg-duo-blue text-white'
                        : 'bg-duo-green text-white'
                    : 'text-[#777777] hover:text-[#3C3C3C] dark:text-[#AFAFAF] dark:hover:text-white',
                )}
              >
                {secId === 'sec0'
                  ? t('learn.sections.sec0Badge')
                  : secId === 'sec2'
                    ? t('learn.sections.sec2Badge')
                    : t('learn.sections.sec1Badge')}
              </button>
            )
          })}
        </div>
      </DuoCard>

      {exploreMode && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border-2 border-duo-purple/50 bg-duo-purple/12 px-3.5 py-2.5 text-xs font-extrabold text-duo-purple"
        >
          <span className="inline-flex items-center gap-2">
            <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('learn.exploreBanner')}</span>
          </span>
        </div>
      )}

      {visibleUnits.map((unit, unitIndex) => {
        const theme = BANNER_STYLES[unit.accentColor] ?? BANNER_STYLES.green
        const unitNodes = nodesByUnit.get(unit.id) ?? []

        return (
          <section key={unit.id} aria-label={unit.title} className="space-y-5">
            {/* Sticky Unit Banner */}
            <div
              className={cn(
                'sticky top-0 z-20 rounded-2xl border-b-4 px-4 py-2.5 shadow-sm',
                theme.banner,
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={cn(
                      'text-[11px] font-extrabold tracking-wider uppercase',
                      theme.subtitle,
                    )}
                  >
                    {t('learn.sectionUnit', {
                      sectionOrder: activeSlot.order,
                      order: unit.order,
                    })}
                  </p>
                  {unitIndex === 0 ? (
                    <h1 className="line-clamp-2 text-base font-extrabold leading-tight">
                      {unit.title}
                    </h1>
                  ) : (
                    <h2 className="line-clamp-2 text-base font-extrabold leading-tight">
                      {unit.title}
                    </h2>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGuideUnit(unit)
                  }}
                  aria-label={`${t('learn.guidebook')} — ${unit.title}`}
                  className={cn(
                    'flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border-2 border-b-4 px-3 py-2 text-xs font-extrabold tracking-wide uppercase select-none transition-transform active:translate-y-[2px]',
                    theme.button,
                  )}
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  <span>{t('learn.guidebook')}</span>
                </button>
              </div>
            </div>

            {/* Winding Vertical S-Curve Path */}
            <div className="relative flex flex-col items-center gap-7 py-2">
              {unitNodes.map((node) => {
                const isCompleted = node.status === 'completed'
                const isActive = node.status === 'active'
                const isChest = node.kind === 'chest'
                const practiceType = node.practiceType
                const radius = 40
                const circumference = 2 * Math.PI * radius
                const dashOffset =
                  circumference - (node.progressPercent / 100) * circumference

                const practiceRingHex =
                  practiceType === 'en_ett'
                    ? '#1CB0F6'
                    : practiceType === 'v2'
                      ? '#FFC800'
                      : practiceType === 'flashcards'
                        ? '#CE82FF'
                        : theme.ringHex

                const practiceActiveClasses =
                  practiceType === 'en_ett'
                    ? 'border-duo-blue-lip bg-duo-blue text-white'
                    : practiceType === 'v2'
                      ? 'border-duo-gold-lip bg-duo-gold text-[#1F2428]'
                      : practiceType === 'flashcards'
                        ? 'border-duo-purple-lip bg-duo-purple text-[#1F1726]'
                        : theme.activeNode

                const practicePreviewClasses =
                  practiceType === 'en_ett'
                    ? 'border-2 border-b-[6px] border-dashed border-duo-blue bg-duo-blue/15 text-duo-blue active:translate-y-[2px]'
                    : practiceType === 'v2'
                      ? 'border-2 border-b-[6px] border-dashed border-duo-gold bg-duo-gold/15 text-[#9A6E00] dark:text-duo-gold active:translate-y-[2px]'
                      : 'border-2 border-b-[6px] border-dashed border-duo-purple bg-duo-purple/15 text-duo-purple active:translate-y-[2px]'

                const renderPracticeIcon = () => {
                  if (practiceType === 'en_ett') {
                    return <Timer className="h-7 w-7 stroke-[2.3]" aria-hidden="true" />
                  }
                  if (practiceType === 'v2') {
                    return (
                      <ArrowLeftRight className="h-7 w-7 stroke-[2.3]" aria-hidden="true" />
                    )
                  }
                  return <Layers className="h-7 w-7 stroke-[2.3]" aria-hidden="true" />
                }

                return (
                  <div
                    key={node.id}
                    className="relative flex flex-col items-center"
                    style={{ transform: `translateX(${node.offsetX}px)` }}
                  >
                    {isActive && (
                      <motion.div
                        animate={{ y: [0, -6, 0] }}
                        transition={{
                          repeat: Infinity,
                          duration: 1.4,
                          ease: 'easeInOut',
                        }}
                        className="pointer-events-none relative mb-2 rounded-xl border-2 border-border-light bg-canvas-light px-3.5 py-1.5 text-xs font-extrabold tracking-wider text-duo-green uppercase shadow-md dark:border-border-dark dark:bg-card-dark"
                      >
                        {t('learn.start')}
                        <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-border-light bg-canvas-light dark:border-border-dark dark:bg-card-dark" />
                      </motion.div>
                    )}

                    <div className="relative flex items-center justify-center">
                      {isActive && (
                        <svg
                          className="pointer-events-none h-[92px] w-[92px] -rotate-90"
                          viewBox="0 0 92 92"
                          aria-hidden="true"
                        >
                          <circle
                            cx="46"
                            cy="46"
                            r={radius}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="6"
                            className="text-border-light dark:text-border-dark"
                          />
                          <circle
                            cx="46"
                            cy="46"
                            r={radius}
                            fill="none"
                            stroke={practiceRingHex}
                            strokeWidth="6"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={dashOffset}
                          />
                        </svg>
                      )}

                      <button
                        type="button"
                        data-practice-type={practiceType}
                        disabled={node.status === 'locked' && !exploreMode}
                        onClick={() => handleNodeClick(node)}
                        aria-label={`${node.title} — ${
                          isCompleted
                            ? t('learn.completed')
                            : isActive
                              ? t('learn.start')
                              : exploreMode
                                ? t('learn.previewAction')
                                : t('learn.locked')
                        }`}
                        className={cn(
                          'flex items-center justify-center select-none transition-transform duration-100',
                          practiceType
                            ? isActive
                              ? 'absolute h-[66px] w-[66px] rounded-[20px]'
                              : 'h-[72px] w-[72px] rounded-[20px]'
                            : isActive
                              ? 'absolute h-[70px] w-[70px] rounded-full'
                              : 'h-[72px] w-[72px] rounded-full',
                          isChest && 'h-[74px] w-[82px] rounded-2xl',
                          isCompleted &&
                            'border-b-[6px] border-duo-gold-lip bg-duo-gold text-[#1F2428] active:translate-y-[3px] active:border-b-2',
                          isActive &&
                            `${practiceActiveClasses} border-b-[6px] active:translate-y-[3px] active:border-b-2`,
                          node.status === 'locked' &&
                            (exploreMode
                              ? practiceType
                                ? practicePreviewClasses
                                : 'border-2 border-dashed border-duo-purple bg-duo-purple/15 text-duo-purple active:translate-y-[2px]'
                              : 'cursor-not-allowed border-b-[6px] border-[#C9C9C9] bg-[#E5E5E5] text-[#9A9A9A] dark:border-[#243239] dark:bg-[#2B3B43] dark:text-[#667882]'),
                        )}
                      >
                        {isChest ? (
                          <Trophy className="h-8 w-8 stroke-[2.3]" aria-hidden="true" />
                        ) : practiceType ? (
                          isCompleted ? (
                            <div className="relative flex items-center justify-center">
                              {renderPracticeIcon()}
                              <Check
                                className="absolute -right-2.5 -bottom-1.5 h-4 w-4 rounded-full bg-white p-0.5 text-duo-gold-lip stroke-[3]"
                                aria-hidden="true"
                              />
                            </div>
                          ) : node.status === 'locked' && !exploreMode ? (
                            <div className="relative flex items-center justify-center">
                              {renderPracticeIcon()}
                              <Lock
                                className="absolute -right-2.5 -bottom-1.5 h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </div>
                          ) : (
                            renderPracticeIcon()
                          )
                        ) : isCompleted ? (
                          <div className="relative flex items-center justify-center">
                            <Star className="h-8 w-8 fill-current" aria-hidden="true" />
                            <Check
                              className="absolute -right-2 -bottom-1 h-4 w-4 rounded-full bg-white p-0.5 text-duo-gold-lip stroke-[3]"
                              aria-hidden="true"
                            />
                          </div>
                        ) : isActive ? (
                          <Play className="ml-0.5 h-8 w-8 fill-current" aria-hidden="true" />
                        ) : (
                          <Lock className="h-7 w-7 stroke-[2.3]" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <div className="mt-2 max-w-[160px] text-center">
                      {isActive && (node.totalSteps ?? 1) > 1 && (
                        <span className="mb-1 inline-block rounded-full bg-duo-green/15 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-duo-green">
                          {t('learn.stepCounter', {
                            done: node.stepsCompleted ?? 0,
                            total: node.totalSteps ?? 3,
                          })}
                        </span>
                      )}
                      <p
                        className={cn(
                          'text-xs font-extrabold',
                          node.status === 'locked' && !exploreMode
                            ? 'text-[#9A9A9A] dark:text-[#667882]'
                            : 'text-[#3C3C3C] dark:text-white',
                        )}
                      >
                        {node.title}
                      </p>
                      <p className="text-[11px] font-semibold text-[#777777] dark:text-[#AFAFAF]">
                        {node.subtitle}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}

      {/* Section Switcher Modal */}
      <dialog
        ref={switcherDialogRef}
        aria-labelledby="section-switcher-title"
        closedby="any"
        onClose={() => setSwitcherOpen(false)}
        onPointerDown={(e) => {
          pressedOutsideRef.current = isPointerOutsideSwitcher(e)
        }}
        onPointerUp={(e) => {
          if (pressedOutsideRef.current && isPointerOutsideSwitcher(e)) {
            setSwitcherOpen(false)
          }
          pressedOutsideRef.current = false
        }}
        className="m-auto w-[calc(100%-24px)] max-w-md rounded-3xl border-2 border-border-light bg-canvas-light p-5 text-[#3C3C3C] shadow-2xl dark:border-border-dark dark:bg-canvas-dark dark:text-white"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1
            id="section-switcher-title"
            className="text-lg font-extrabold text-[#3C3C3C] dark:text-white"
          >
            {t('learn.sections.switcherLabel')}
          </h1>
          <button
            type="button"
            onClick={() => setSwitcherOpen(false)}
            aria-label={t('learn.sections.closeSwitcher')}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#777777] hover:bg-black/5 dark:text-[#AFAFAF] dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2.5">
          {CURRICULUM_SECTION_SLOTS.map((slot) => {
            const isActive = activeSectionId === slot.id
            return (
              <button
                key={slot.id}
                type="button"
                disabled={!slot.available}
                onClick={() => {
                  if (!slot.available) return
                  setActiveSectionId(slot.id as ActiveSectionId)
                  setSwitcherOpen(false)
                }}
                className={cn(
                  'flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border-2 border-b-4 px-3.5 py-2.5 text-left select-none transition-colors',
                  !slot.available
                    ? 'cursor-not-allowed border-border-light/60 bg-card-light/50 opacity-65 dark:border-border-dark/60 dark:bg-card-dark/50'
                    : isActive
                      ? 'border-duo-blue bg-duo-blue/15'
                      : 'border-border-light bg-card-light hover:border-duo-blue/50 dark:border-border-dark dark:bg-card-dark',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold uppercase',
                      !slot.available
                        ? 'bg-border-light text-[#777777] dark:bg-border-dark dark:text-[#AFAFAF]'
                        : slot.id === 'sec0'
                          ? 'bg-duo-purple text-[#1F1726]'
                          : slot.id === 'sec2'
                            ? 'bg-duo-blue text-white'
                            : 'bg-duo-green text-white',
                    )}
                  >
                    {slot.cefr}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-[#3C3C3C] dark:text-white">
                      {t(slot.titleKey)}
                    </p>
                    <p className="truncate text-xs font-semibold text-[#777777] dark:text-[#AFAFAF]">
                      {t(slot.subtitleKey, { count: wordCountByLevel.get(slot.cefr) ?? 0 })}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-lg px-2 py-1 text-[10px] font-extrabold uppercase',
                    !slot.available
                      ? 'bg-border-light text-[#777777] dark:bg-border-dark dark:text-[#AFAFAF]'
                      : isActive
                        ? 'bg-duo-blue text-white'
                        : 'bg-black/5 text-[#777777] dark:bg-white/10 dark:text-[#AFAFAF]',
                  )}
                >
                  {!slot.available
                    ? t('learn.sections.comingSoon')
                    : isActive
                      ? t('learn.sections.activeBadge')
                      : slot.cefr}
                </span>
              </button>
            )
          })}
        </div>
      </dialog>

      <GuidebookModal
        unit={selectedGuideUnit}
        onClose={() => setSelectedGuideUnit(null)}
      />
      <LessonPreviewModal
        node={selectedNode}
        lexemes={selectedNodeLexemes}
        exploreMode={exploreMode}
        onClose={() => setSelectedNode(null)}
      />
    </div>
  )
}
