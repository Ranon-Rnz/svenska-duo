import { BookOpen, Check, Lock, Play, Star, Trophy } from 'lucide-react'
import { motion } from 'framer-motion'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LessonNode } from '../../core/types/domain'
import { triggerLightHaptic } from '../../core/haptics/hapticsService'
import { useAppStore } from '../../data/stores/useAppStore'
import { cn } from '../../ui/utils/cn'
import { GuidebookModal } from './GuidebookModal'
import { LessonPreviewModal } from './LessonPreviewModal'

export interface LearnPageProps {
  nodes: LessonNode[]
}

export function LearnPage({ nodes }: LearnPageProps) {
  const { t } = useTranslation()
  const hapticsEnabled = useAppStore((s) => s.hapticsEnabled)
  const [guidebookOpen, setGuidebookOpen] = useState(false)
  const [selectedNode, setSelectedNode] = useState<LessonNode | null>(null)

  const handleNodeClick = (node: LessonNode) => {
    if (hapticsEnabled) {
      void triggerLightHaptic()
    }
    if (node.status === 'active' || node.status === 'completed') {
      setSelectedNode(node)
    }
  }

  return (
    <div className="space-y-6">
      {/* Sticky Unit Banner */}
      <section
        aria-label={t('learn.unitTitle')}
        className="sticky top-[calc(56px+var(--safe-top))] z-20 rounded-2xl border-b-4 border-duo-green-lip bg-duo-green px-4 py-3 text-white shadow-sm"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold tracking-wider text-white/85 uppercase">
              {t('learn.sectionUnit')}
            </p>
            <h1 className="truncate text-lg font-extrabold leading-tight">
              {t('learn.unitTitle')}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => {
              if (hapticsEnabled) void triggerLightHaptic()
              setGuidebookOpen(true)
            }}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border-2 border-white/30 border-b-4 bg-white/15 px-3 py-2 text-xs font-extrabold tracking-wide text-white uppercase select-none transition-transform active:translate-y-[2px]"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>{t('learn.guidebook')}</span>
          </button>
        </div>
      </section>

      {/* Winding Vertical S-Curve Path */}
      <section aria-label="Unit Path" className="relative flex flex-col items-center gap-7 py-4">
        {nodes.map((node) => {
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
              {/* Floating bouncing START tooltip above active node */}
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

              {/* Circular 3D Node / Progress Ring */}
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
                      stroke="#58CC02"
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
                  aria-label={`${t(node.title)} — ${
                    isCompleted
                      ? t('learn.completed')
                      : isActive
                        ? t('learn.start')
                        : t('learn.locked')
                  }`}
                  className={cn(
                    'flex items-center justify-center select-none transition-transform duration-100',
                    isActive ? 'absolute h-[70px] w-[70px] rounded-full' : 'h-[72px] w-[72px] rounded-full',
                    isChest && 'h-[74px] w-[82px] rounded-2xl',
                    isCompleted &&
                      'border-b-[6px] border-duo-gold-lip bg-duo-gold text-[#1F2428] active:translate-y-[3px] active:border-b-2',
                    isActive &&
                      'border-b-[6px] border-duo-green-lip bg-duo-green text-white active:translate-y-[3px] active:border-b-2',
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

              {/* Compact Node Caption */}
              <div className="mt-2 text-center">
                <p
                  className={cn(
                    'text-xs font-extrabold',
                    node.status === 'locked'
                      ? 'text-[#9A9A9A] dark:text-[#667882]'
                      : 'text-[#3C3C3C] dark:text-white',
                  )}
                >
                  {t(node.title)}
                </p>
                <p className="text-[11px] font-semibold text-[#777777] dark:text-[#AFAFAF]">
                  {t(node.subtitle)}
                </p>
              </div>
            </div>
          )
        })}
      </section>

      <GuidebookModal
        open={guidebookOpen}
        onClose={() => setGuidebookOpen(false)}
      />
      <LessonPreviewModal
        node={selectedNode}
        onClose={() => setSelectedNode(null)}
      />
    </div>
  )
}
