import { db } from '../../data/db'
import { notifyProgressMutated } from '../../data/sync/syncSignal'
import {
  buildEmptyHeatmap,
  computeStreakFromReviewLogs,
  createInitialUserStats,
  recordDailyQuestIncrementInTx,
  recordExerciseResult,
  toLocalDateKey,
} from '../fsrs'
import type { EnEttStats, HeatmapDay, Lexeme, UserStats } from '../types/domain'
import { buildEnEttNounPool } from './enEttEngine'

export const EN_ETT_STATS_META_KEY = 'enEttStats'

export function createEmptyEnEttStats(): EnEttStats {
  return {
    totalRounds: 0,
    bestScore: 0,
    bestAccuracy: 0,
    totalCorrect: 0,
    totalAttempts: 0,
    lastPracticedAt: '',
  }
}

export function parseEnEttStats(rawValue?: string): EnEttStats {
  if (!rawValue) return createEmptyEnEttStats()
  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyEnEttStats()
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
    return createEmptyEnEttStats()
  }
}

export async function loadEnEttStats(): Promise<EnEttStats> {
  const row = await db.metadata.get(EN_ETT_STATS_META_KEY)
  return parseEnEttStats(row?.value)
}

export async function loadEnEttPool(exploreMode: boolean): Promise<Lexeme[]> {
  const [lexemes, cards, progressRows] = await Promise.all([
    db.lexemes.toArray(),
    db.fsrsCards.toArray(),
    db.lessonProgress.toArray(),
  ])

  const unlockedUnitIds = new Set<string>()
  for (const row of progressRows) {
    if (row.status === 'active' || row.status === 'completed') {
      unlockedUnitIds.add(row.unitId)
    }
  }

  return buildEnEttNounPool(lexemes, cards, unlockedUnitIds, exploreMode)
}

let mistakeWriteQueue: Promise<unknown> = Promise.resolve()

export function recordEnEttMistake(lexemeId: string): Promise<void> {
  const next = mistakeWriteQueue.then(async () => {
    await recordExerciseResult(lexemeId, {
      correct: false,
      hintsUsed: false,
      source: 'weak_drill',
    })
  })
  mistakeWriteQueue = next.catch(() => {})
  return next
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

export async function completeEnEttRound(params: {
  correctCount: number
  attemptsCount: number
  xpEarned: number
  now?: Date
}): Promise<{ stats: EnEttStats; userStats: UserStats }> {
  // Ensure any queued mistake writes finish before finalizing userStats & sync.
  await mistakeWriteQueue.catch(() => {})

  const now = params.now ?? new Date()
  const nowIso = now.toISOString()
  const todayKey = toLocalDateKey(now)
  const xpEarned = Math.max(0, Math.round(params.xpEarned))
  const accuracy =
    params.attemptsCount > 0
      ? Math.round((params.correctCount / params.attemptsCount) * 100)
      : 0

  const result = await db.transaction(
    'rw',
    [db.metadata, db.userStats, db.reviewLogs, db.fsrsCards],
    async () => {
      const [metaRow, currentStats, allLogs, allCards] = await Promise.all([
        db.metadata.get(EN_ETT_STATS_META_KEY),
        db.userStats.get('local-user'),
        db.reviewLogs.toArray(),
        db.fsrsCards.toArray(),
      ])

      const prev = parseEnEttStats(metaRow?.value)
      const nextStats: EnEttStats = {
        totalRounds: prev.totalRounds + 1,
        bestScore: Math.max(prev.bestScore, params.correctCount),
        bestAccuracy: Math.max(prev.bestAccuracy, accuracy),
        totalCorrect: prev.totalCorrect + params.correctCount,
        totalAttempts: prev.totalAttempts + params.attemptsCount,
        lastPracticedAt: nowIso,
      }

      await db.metadata.put({
        key: EN_ETT_STATS_META_KEY,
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
  return result
}
