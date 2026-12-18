import rawV2Drills from '../../data/curriculum/v2-drills.json'
import { db } from '../../data/db'
import { notifyProgressMutated } from '../../data/sync/syncSignal'
import {
  buildEmptyHeatmap,
  computeStreakFromReviewLogs,
  createInitialUserStats,
  recordDailyQuestIncrementInTx,
  toLocalDateKey,
} from '../fsrs'
import type { HeatmapDay, UserStats, V2Stats } from '../types/domain'
import type { V2DrillItem } from './v2Engine'

export const V2_STATS_META_KEY = 'v2Stats'

export const V2_DRILLS: readonly V2DrillItem[] = rawV2Drills as V2DrillItem[]

export function createEmptyV2Stats(): V2Stats {
  return {
    totalRounds: 0,
    bestScore: 0,
    bestAccuracy: 0,
    totalCorrect: 0,
    totalAttempts: 0,
    lastPracticedAt: '',
  }
}

export function parseV2Stats(rawValue?: string): V2Stats {
  if (!rawValue) return createEmptyV2Stats()
  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyV2Stats()
    }
    const obj = parsed as Record<string, unknown>
    const num = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0
    return {
      totalRounds: num(obj.totalRounds),
      bestScore: num(obj.bestScore),
      bestAccuracy: Math.min(100, num(obj.bestAccuracy)),
      totalCorrect: num(obj.totalCorrect),
      totalAttempts: num(obj.totalAttempts),
      lastPracticedAt:
        typeof obj.lastPracticedAt === 'string' ? obj.lastPracticedAt : '',
    }
  } catch {
    return createEmptyV2Stats()
  }
}

export async function loadV2Stats(): Promise<V2Stats> {
  const row = await db.metadata.get(V2_STATS_META_KEY)
  return parseV2Stats(row?.value)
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

export async function completeV2Round(params: {
  correctCount: number
  attemptsCount: number
  xpEarned: number
  now?: Date
}): Promise<{ stats: V2Stats; userStats: UserStats }> {
  const now = params.now ?? new Date()
  const nowIso = now.toISOString()
  const todayKey = toLocalDateKey(now)
  const xpEarned = Math.max(0, Math.round(params.xpEarned))
  const accuracy =
    params.attemptsCount > 0
      ? Math.round((params.correctCount / params.attemptsCount) * 100)
      : 0

  const res = await db.transaction(
    'rw',
    [db.metadata, db.userStats, db.reviewLogs, db.fsrsCards],
    async () => {
      const [metaRow, currentStats, allLogs, allCards] = await Promise.all([
        db.metadata.get(V2_STATS_META_KEY),
        db.userStats.get('local-user'),
        db.reviewLogs.toArray(),
        db.fsrsCards.toArray(),
      ])

      const prev = parseV2Stats(metaRow?.value)
      const nextStats: V2Stats = {
        totalRounds: prev.totalRounds + 1,
        bestScore: Math.max(prev.bestScore, params.correctCount),
        bestAccuracy: Math.max(prev.bestAccuracy, accuracy),
        totalCorrect: prev.totalCorrect + params.correctCount,
        totalAttempts: prev.totalAttempts + params.attemptsCount,
        lastPracticedAt: nowIso,
      }

      await db.metadata.put({
        key: V2_STATS_META_KEY,
        value: JSON.stringify(nextStats),
        updatedAt: nowIso,
      })

      const baseUserStats = currentStats ?? createInitialUserStats(now)
      const isSameDay = baseUserStats.lastActiveDate === todayKey
      const nextDailyXp = isSameDay ? baseUserStats.dailyXp + xpEarned : xpEarned
      const nextTotalXp = baseUserStats.totalXp + xpEarned
      const streakFromLogs = computeStreakFromReviewLogs(allLogs, now)

      const nextUserStats: UserStats = {
        ...baseUserStats,
        streakDays: Math.max(1, streakFromLogs),
        dailyXp: nextDailyXp,
        totalXp: nextTotalXp,
        wordsLearned: allCards.filter((c) => c.reps > 0).length,
        wordsMastered: allCards.filter((c) => c.bucket === 'mastered').length,
        lastActiveDate: todayKey,
        heatmap: mergeHeatmapWithXp(baseUserStats.heatmap, todayKey, xpEarned, now),
      }
      await db.userStats.put(nextUserStats)

      await recordDailyQuestIncrementInTx(
        todayKey,
        { reviewItemsToday: Math.max(1, Math.min(5, params.attemptsCount)) },
        nowIso,
      )

      return { stats: nextStats, userStats: nextUserStats }
    },
  )

  notifyProgressMutated()
  return res
}
