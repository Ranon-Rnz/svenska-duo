import { db } from '../../data/db'
import { notifyProgressMutated } from '../../data/sync/syncSignal'
import {
  buildEmptyHeatmap,
  computeStreakFromReviewLogs,
  createInitialUserStats,
  recordDailyQuestIncrementInTx,
  toLocalDateKey,
} from '../fsrs'
import type { HeatmapDay, UserStats } from '../types/domain'
import {
  mergeMinimalPairOutcomes,
  summarizeMinimalPairStats,
  type MinimalPairStatsMap,
  type MinimalPairSummary,
} from './minimalPairsEngine'

export const MINIMAL_PAIR_STATS_META_KEY = 'minimalPairStats'

export function parseMinimalPairStats(rawValue?: string): MinimalPairStatsMap {
  if (!rawValue) return {}
  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const clean: MinimalPairStatsMap = {}
    for (const [pairId, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as { attempts?: unknown }).attempts === 'number' &&
        typeof (entry as { correct?: unknown }).correct === 'number'
      ) {
        clean[pairId] = {
          attempts: Math.max(0, (entry as { attempts: number }).attempts),
          correct: Math.max(0, (entry as { correct: number }).correct),
          lastPracticedAt:
            typeof (entry as { lastPracticedAt?: unknown }).lastPracticedAt ===
            'string'
              ? (entry as { lastPracticedAt: string }).lastPracticedAt
              : '',
        }
      }
    }
    return clean
  } catch {
    return {}
  }
}

export async function loadMinimalPairStats(): Promise<{
  statsMap: MinimalPairStatsMap
  summary: MinimalPairSummary
}> {
  const row = await db.metadata.get(MINIMAL_PAIR_STATS_META_KEY)
  const statsMap = parseMinimalPairStats(row?.value)
  return {
    statsMap,
    summary: summarizeMinimalPairStats(statsMap),
  }
}

function xpToHeatmapLevel(xp: number): 0 | 1 | 2 | 3 | 4 {
  if (xp <= 0) return 0
  if (xp < 15) return 1
  if (xp < 30) return 2
  if (xp < 50) return 3
  return 4
}

function mergeHeatmapWithXp(
  existing: HeatmapDay[],
  todayKey: string,
  xpAdded: number,
  now: Date,
): HeatmapDay[] {
  const byDate = new Map<string, number>()
  for (const day of existing) {
    byDate.set(day.date, day.xp)
  }
  byDate.set(todayKey, (byDate.get(todayKey) ?? 0) + xpAdded)

  return buildEmptyHeatmap(now).map((slot) => {
    const xp = byDate.get(slot.date) ?? 0
    return {
      date: slot.date,
      xp,
      level: xpToHeatmapLevel(xp),
    }
  })
}

export async function completeMinimalPairRound(params: {
  outcomes: ReadonlyArray<{ pairId: string; correct: boolean }>
  xpEarned: number
  now?: Date
}): Promise<{
  statsMap: MinimalPairStatsMap
  summary: MinimalPairSummary
  userStats: UserStats
}> {
  const now = params.now ?? new Date()
  const nowIso = now.toISOString()
  const todayKey = toLocalDateKey(now)
  const xpEarned = Math.max(0, Math.round(params.xpEarned))

  const res = await db.transaction(
    'rw',
    [db.metadata, db.userStats, db.reviewLogs, db.fsrsCards],
    async () => {
      const [metaRow, currentStats, allLogs, allCards] = await Promise.all([
        db.metadata.get(MINIMAL_PAIR_STATS_META_KEY),
        db.userStats.get('local-user'),
        db.reviewLogs.toArray(),
        db.fsrsCards.toArray(),
      ])

      const existingMap = parseMinimalPairStats(metaRow?.value)
      const nextMap = mergeMinimalPairOutcomes(
        existingMap,
        params.outcomes,
        nowIso,
      )
      await db.metadata.put({
        key: MINIMAL_PAIR_STATS_META_KEY,
        value: JSON.stringify(nextMap),
        updatedAt: nowIso,
      })

      const baseStats = currentStats ?? createInitialUserStats(now)
      const isSameDay = baseStats.lastActiveDate === todayKey
      const nextDailyXp = isSameDay ? baseStats.dailyXp + xpEarned : xpEarned
      const nextTotalXp = baseStats.totalXp + xpEarned
      const streakFromLogs = computeStreakFromReviewLogs(allLogs, now)

      const nextUserStats: UserStats = {
        ...baseStats,
        streakDays: Math.max(1, streakFromLogs),
        dailyXp: nextDailyXp,
        totalXp: nextTotalXp,
        wordsLearned: allCards.filter((c) => c.reps > 0).length,
        wordsMastered: allCards.filter((c) => c.bucket === 'mastered').length,
        lastActiveDate: todayKey,
        heatmap: mergeHeatmapWithXp(baseStats.heatmap, todayKey, xpEarned, now),
      }
      await db.userStats.put(nextUserStats)
      await recordDailyQuestIncrementInTx(
        todayKey,
        { minimalPairsRoundsToday: 1 },
        nowIso,
      )

      return {
        statsMap: nextMap,
        summary: summarizeMinimalPairStats(nextMap),
        userStats: nextUserStats,
      }
    },
  )
  notifyProgressMutated()
  return res
}
