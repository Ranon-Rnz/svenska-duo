import { BookOpen, Check, Lock, Play, Star, Trophy } from 'lucide-react'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { triggerLightHaptic } from '../../core/haptics/hapticsService'
import type {
  CourseUnit,
  LessonNode,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
  UnitAccentColor,
} from '../../core/types/domain'
import { useAppStore } from '../../data/stores/useAppStore'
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
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const [selectedGuideUnit, setSelectedGuideUnit] = useState<CourseUnit | null>(null)
  const [selectedNode, setSelectedNode] = useState<LessonNode | null>(null)

  const progressMap = useMemo(
    () => new Map(progress.map((row) => [row.nodeId, row])),
    [progress],
  )

  const lexemeMap = useMemo(
    () => new Map(lexemes.map((lex) => [lex.id, lex])),
    [lexemes],
  )

  const sortedUnits = useMemo(
    () => [...units].sort((a, b) => a.order - b.order),
    [units],
  )

  const nodesByUnit = useMemo(() => {
    const grouped = new Map<string, LessonNode[]>()
    const sourceNodes =
      nodes.length > 0 ? nodes : sortedUnits.flatMap((u) => u.nodes)

    for (const spec of sourceNodes) {
      const prog = progressMap.get(spec.id)
      const status =
        prog?.status ?? (spec.id === 'sec1-unit1-node1' ? 'active' : 'locked')
      const progressPercent =
        status === 'completed'
          ? 100
          : prog && prog.totalSteps > 0
            ? Math.round((prog.completedCount / prog.totalSteps) * 100)
            : 0
      const list = grouped.get(spec.unitId) ?? []
      list.push({
        ...spec,
        status,
        progressPercent,
      })
      grouped.set(spec.unitId, list)
    }

    for (const list of grouped.values()) {
      list.sort((a, b) => a.order - b.order)
    }
    return grouped
  }, [nodes, progressMap, sortedUnits])

  const selectedNodeLexemes = useMemo(() => {
    if (!selectedNode) return []
    return selectedNode.lexemeIds
      .map((id) => lexemeMap.get(id))
      .filter((lex): lex is Lexeme => Boolean(lex))
  }, [lexemeMap, selectedNode])

  const handleNodeClick = (node: LessonNode) => {
    if (hapticsEnabled) {
      void triggerLightHaptic()
    }
    if (node.status === 'active' || node.status === 'completed') {
      setSelectedNode(node)
    }
  }

  return (
    <div className="space-y-8 pb-4">
      {sortedUnits.map((unit, unitIndex) => {
        const theme = BANNER_STYLES[unit.accentColor] ?? BANNER_STYLES.green
        const unitNodes = nodesByUnit.get(unit.id) ?? []

        return (
          <section key={unit.id} aria-label={unit.title} className="space-y-5">
            {/* Sticky Unit Banner */}
            <div
              className={cn(
                'sticky top-[calc(58px+var(--safe-top))] z-20 rounded-2xl border-b-4 px-4 py-3 shadow-sm',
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
                    {t('learn.sectionUnit', { order: unit.order })}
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
                    if (hapticsEnabled) void triggerLightHaptic()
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
                const radius = 40
                const circumference = 2 * Math.PI * radius
                const dashOffset =
                  circumference - (node.progressPercent / 100) * circumference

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
                            stroke={theme.ringHex}
                            strokeWidth="6"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={dashOffset}
                          />
                        </svg>
                      )}

                      <button
                        type="button"
                        disabled={node.status === 'locked'}
                        onClick={() => handleNodeClick(node)}
                        aria-label={`${node.title} — ${
                          isCompleted
                            ? t('learn.completed')
                            : isActive
                              ? t('learn.start')
                              : t('learn.locked')
                        }`}
                        className={cn(
                          'flex items-center justify-center select-none transition-transform duration-100',
                          isActive
                            ? 'absolute h-[70px] w-[70px] rounded-full'
                            : 'h-[72px] w-[72px] rounded-full',
                          isChest && 'h-[74px] w-[82px] rounded-2xl',
                          isCompleted &&
                            'border-b-[6px] border-duo-gold-lip bg-duo-gold text-[#1F2428] active:translate-y-[3px] active:border-b-2',
                          isActive &&
                            `${theme.activeNode} border-b-[6px] active:translate-y-[3px] active:border-b-2`,
                          node.status === 'locked' &&
                            'cursor-not-allowed border-b-[6px] border-[#C9C9C9] bg-[#E5E5E5] text-[#9A9A9A] dark:border-[#243239] dark:bg-[#2B3B43] dark:text-[#667882]',
                        )}
                      >
                        {isChest ? (
                          <Trophy className="h-8 w-8 stroke-[2.3]" aria-hidden="true" />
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
                      <p
                        className={cn(
                          'text-xs font-extrabold',
                          node.status === 'locked'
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

      <GuidebookModal
        unit={selectedGuideUnit}
        onClose={() => setSelectedGuideUnit(null)}
      />
      <LessonPreviewModal
        node={selectedNode}
        lexemes={selectedNodeLexemes}
        onClose={() => setSelectedNode(null)}
      />
    </div>
  )
}
