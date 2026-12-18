import {
  computeMasteryBucket,
  computeStrengthPercent,
} from '../../core/fsrs/fsrsEngine.ts'
import type { MinimalPairStatsMap } from '../../core/minimalPairs/minimalPairsEngine'
import type {
  CefrLevel,
  CourseUnit,
  DailyQuestActivity,
  EnEttStats,
  FSRSCardRecord,
  HeatmapDay,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
  MinimalPair,
  MistakeLogRecord,
  ReviewLogRecord,
  SyncedPreferences,
  UserStats,
  V2Stats,
} from '../../core/types/domain'

export interface SyncSnapshot {
  version: number
  exportedAt: string
  curriculumId?: string
  units?: CourseUnit[]
  lessonNodes?: LessonNodeSpec[]
  minimalPairs?: MinimalPair[]
  lexemes: Lexeme[]
  fsrsCards: FSRSCardRecord[]
  reviewLogs: ReviewLogRecord[]
  lessonProgress: LessonProgress[]
  mistakeLogs?: MistakeLogRecord[]
  userStats: UserStats | null
  dailyQuests?: Record<string, DailyQuestActivity>
  minimalPairStats?: MinimalPairStatsMap
  enEttStats?: EnEttStats
  v2Stats?: V2Stats
  preferences?: SyncedPreferences
}

const PROGRESS_STATUS_RANK: Record<LessonProgress['status'], number> = {
  locked: 1,
  active: 2,
  completed: 3,
}

const CEFR_RANK: Record<CefrLevel, number> = {
  A0: 0,
  A1: 1,
  A2: 2,
  B1: 3,
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? 0 : parsed
}

function maxIsoTimestamp(a?: string, b?: string): string | undefined {
  const aMs = parseTimestampMs(a)
  const bMs = parseTimestampMs(b)
  if (aMs === 0 && bMs === 0) return a ?? b
  return bMs > aMs ? b : a
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function xpToHeatmapLevel(xp: number): 0 | 1 | 2 | 3 | 4 {
  if (xp <= 0) return 0
  if (xp < 15) return 1
  if (xp < 30) return 2
  if (xp < 50) return 3
  return 4
}

function buildWindowedHeatmap(
  xpByDate: Map<string, number>,
  anchorDate: Date,
): HeatmapDay[] {
  const days: HeatmapDay[] = []
  const cursor = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate(),
  )
  cursor.setDate(cursor.getDate() - 48)
  for (let i = 0; i < 49; i += 1) {
    const dateKey = toLocalDateKey(cursor)
    const xp = xpByDate.get(dateKey) ?? 0
    days.push({
      date: dateKey,
      xp,
      level: xpToHeatmapLevel(xp),
    })
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

function computeStreakAnchored(
  logs: Pick<ReviewLogRecord, 'reviewedAt'>[],
  anchorDate: Date,
): number {
  if (logs.length === 0) return 0
  const activeDates = new Set<string>()
  for (const log of logs) {
    const parsed = new Date(log.reviewedAt)
    if (!Number.isNaN(parsed.getTime())) {
      activeDates.add(toLocalDateKey(parsed))
    }
  }
  const anchorKey = toLocalDateKey(anchorDate)
  const yesterday = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate() - 1,
  )
  const yesterdayKey = toLocalDateKey(yesterday)

  let cursor: Date | null = null
  if (activeDates.has(anchorKey)) {
    cursor = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth(),
      anchorDate.getDate(),
    )
  } else if (activeDates.has(yesterdayKey)) {
    cursor = yesterday
  } else {
    return 0
  }

  let streak = 0
  while (activeDates.has(toLocalDateKey(cursor))) {
    streak += 1
    cursor = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() - 1,
    )
  }
  return streak
}

function pickWinningCard(a: FSRSCardRecord, b: FSRSCardRecord): FSRSCardRecord {
  const aReviewMs = parseTimestampMs(a.lastReview)
  const bReviewMs = parseTimestampMs(b.lastReview)

  let winner: FSRSCardRecord
  if (aReviewMs !== bReviewMs) {
    winner = bReviewMs > aReviewMs ? b : a
  } else if (a.reps !== b.reps) {
    winner = b.reps > a.reps ? b : a
  } else if (a.lapses !== b.lapses) {
    winner = b.lapses > a.lapses ? b : a
  } else if (a.stability !== b.stability) {
    winner = b.stability > a.stability ? b : a
  } else {
    winner = (b.weakScore ?? 0) > (a.weakScore ?? 0) ? b : a
  }

  const weakScore = winner.weakScore ?? 0
  return {
    ...winner,
    weakScore,
    lastErrorAt: maxIsoTimestamp(a.lastErrorAt, b.lastErrorAt) ?? winner.lastErrorAt,
    bucket: computeMasteryBucket(
      winner.state,
      winner.reps,
      winner.lapses,
      winner.stability,
      weakScore,
    ),
    strengthPercent: computeStrengthPercent(
      winner.state,
      winner.reps,
      winner.lapses,
      winner.stability,
      weakScore,
    ),
  }
}

function mergeLessonProgressRows(
  localRows: LessonProgress[],
  remoteRows: LessonProgress[],
): LessonProgress[] {
  const byNode = new Map<string, LessonProgress>()

  const upsert = (row: LessonProgress) => {
    const existing = byNode.get(row.nodeId)
    if (!existing) {
      byNode.set(row.nodeId, { ...row })
      return
    }
    const existingRank = PROGRESS_STATUS_RANK[existing.status]
    const nextRank = PROGRESS_STATUS_RANK[row.status]
    const primary = nextRank > existingRank ? row : existing
    const status = nextRank >= existingRank ? row.status : existing.status
    const totalSteps = Math.max(1, primary.totalSteps || existing.totalSteps || 3)

    const existingSteps =
      existing.stepsCompleted ??
      (existing.status === 'completed' ? totalSteps : 0)
    const rowSteps =
      row.stepsCompleted ?? (row.status === 'completed' ? totalSteps : 0)
    const hasSteps =
      existing.stepsCompleted !== undefined || row.stepsCompleted !== undefined
    const mergedSteps =
      status === 'completed'
        ? totalSteps
        : Math.min(totalSteps, Math.max(existingSteps, rowSteps))

    byNode.set(row.nodeId, {
      nodeId: row.nodeId,
      unitId: primary.unitId,
      status,
      totalSteps,
      completedCount:
        status === 'completed'
          ? Math.max(totalSteps, existing.completedCount, row.completedCount)
          : Math.max(existing.completedCount, row.completedCount),
      stepsCompleted: hasSteps || status === 'completed' ? mergedSteps : undefined,
      lastCompletedAt: maxIsoTimestamp(existing.lastCompletedAt, row.lastCompletedAt),
    })
  }

  for (const row of localRows) upsert(row)
  for (const row of remoteRows) upsert(row)

  return [...byNode.values()].sort((a, b) => a.nodeId.localeCompare(b.nodeId))
}

function mergeReviewLogs(
  localLogs: ReviewLogRecord[],
  remoteLogs: ReviewLogRecord[],
): ReviewLogRecord[] {
  const deduped = new Map<string, ReviewLogRecord>()
  const add = (log: ReviewLogRecord) => {
    const key = `${log.cardId}|${log.reviewedAt}|${log.rating}|${log.state}`
    if (!deduped.has(key)) {
      deduped.set(key, { ...log })
    }
  }
  for (const log of localLogs) add(log)
  for (const log of remoteLogs) add(log)

  return [...deduped.values()].sort((a, b) => {
    const diff = parseTimestampMs(a.reviewedAt) - parseTimestampMs(b.reviewedAt)
    if (diff !== 0) return diff
    return a.cardId.localeCompare(b.cardId)
  })
}

function mergeMistakeLogs(
  localLogs: MistakeLogRecord[] = [],
  remoteLogs: MistakeLogRecord[] = [],
): MistakeLogRecord[] {
  const deduped = new Map<string, MistakeLogRecord>()
  const add = (log: MistakeLogRecord) => {
    const key = `${log.lexemeId}|${log.source}|${log.createdAt}|${log.hintsUsed ? 1 : 0}`
    if (!deduped.has(key)) {
      deduped.set(key, { ...log })
    }
  }
  for (const log of localLogs) add(log)
  for (const log of remoteLogs) add(log)

  return [...deduped.values()].sort((a, b) => {
    const diff = parseTimestampMs(a.createdAt) - parseTimestampMs(b.createdAt)
    if (diff !== 0) return diff
    return a.lexemeId.localeCompare(b.lexemeId)
  })
}

function mergeDailyQuests(
  localQuests?: Record<string, DailyQuestActivity>,
  remoteQuests?: Record<string, DailyQuestActivity>,
): Record<string, DailyQuestActivity> | undefined {
  if (!localQuests && !remoteQuests) return undefined
  const keys = new Set([
    ...Object.keys(localQuests ?? {}),
    ...Object.keys(remoteQuests ?? {}),
  ])
  if (keys.size === 0) return {}

  const merged: Record<string, DailyQuestActivity> = {}
  for (const dateKey of [...keys].sort()) {
    const a = localQuests?.[dateKey]
    const b = remoteQuests?.[dateKey]
    merged[dateKey] = {
      dateKey,
      lessonStepsToday: Math.max(a?.lessonStepsToday ?? 0, b?.lessonStepsToday ?? 0),
      flashcardsToday: Math.max(a?.flashcardsToday ?? 0, b?.flashcardsToday ?? 0),
      minimalPairsRoundsToday: Math.max(
        a?.minimalPairsRoundsToday ?? 0,
        b?.minimalPairsRoundsToday ?? 0,
      ),
      reviewItemsToday: Math.max(a?.reviewItemsToday ?? 0, b?.reviewItemsToday ?? 0),
    }
  }
  return merged
}

function mergeMinimalPairStatsMaps(
  localMap?: MinimalPairStatsMap,
  remoteMap?: MinimalPairStatsMap,
): MinimalPairStatsMap | undefined {
  if (!localMap && !remoteMap) return undefined
  const keys = new Set([
    ...Object.keys(localMap ?? {}),
    ...Object.keys(remoteMap ?? {}),
  ])
  const merged: MinimalPairStatsMap = {}
  for (const pairId of [...keys].sort()) {
    const a = localMap?.[pairId]
    const b = remoteMap?.[pairId]
    if (!a && b) {
      merged[pairId] = { ...b }
    } else if (a && !b) {
      merged[pairId] = { ...a }
    } else if (a && b) {
      if (b.attempts !== a.attempts) {
        merged[pairId] = b.attempts > a.attempts ? { ...b } : { ...a }
      } else if (b.correct !== a.correct) {
        merged[pairId] = b.correct > a.correct ? { ...b } : { ...a }
      } else {
        const aMs = parseTimestampMs(a.lastPracticedAt)
        const bMs = parseTimestampMs(b.lastPracticedAt)
        merged[pairId] = bMs > aMs ? { ...b } : { ...a }
      }
    }
  }
  return merged
}

function mergeDrillStats<T extends EnEttStats | V2Stats>(
  localStats?: T,
  remoteStats?: T,
): T | undefined {
  if (!localStats && !remoteStats) return undefined
  if (!localStats) return remoteStats ? { ...remoteStats } : undefined
  if (!remoteStats) return { ...localStats }

  const aMs = parseTimestampMs(localStats.lastPracticedAt)
  const bMs = parseTimestampMs(remoteStats.lastPracticedAt)
  const primary =
    remoteStats.totalRounds !== localStats.totalRounds
      ? remoteStats.totalRounds > localStats.totalRounds
        ? remoteStats
        : localStats
      : bMs !== aMs
        ? bMs > aMs
          ? remoteStats
          : localStats
        : remoteStats.totalCorrect >= localStats.totalCorrect
          ? remoteStats
          : localStats

  return {
    ...primary,
    totalRounds: Math.max(localStats.totalRounds, remoteStats.totalRounds),
    bestScore: Math.max(localStats.bestScore, remoteStats.bestScore),
    bestAccuracy: Math.max(localStats.bestAccuracy, remoteStats.bestAccuracy),
    lastPracticedAt:
      maxIsoTimestamp(localStats.lastPracticedAt, remoteStats.lastPracticedAt) ??
      primary.lastPracticedAt,
  }
}

function mergeUserStats(
  localStats: UserStats | null,
  remoteStats: UserStats | null,
  mergedCards: FSRSCardRecord[],
  mergedLogs: ReviewLogRecord[],
  localExportedMs: number,
  remoteExportedMs: number,
  now?: Date,
): UserStats | null {
  if (!localStats && !remoteStats) return null
  const primary =
    localStats && remoteStats
      ? remoteExportedMs > localExportedMs
        ? remoteStats
        : localStats
      : (localStats ?? remoteStats)!

  const wordsLearned = mergedCards.filter((c) => c.reps > 0).length
  const wordsMastered = mergedCards.filter((c) => c.bucket === 'mastered').length

  if (!localStats || !remoteStats) {
    return {
      ...primary,
      wordsLearned,
      wordsMastered,
    }
  }

  const xpByDate = new Map<string, number>()
  for (const day of localStats.heatmap) {
    xpByDate.set(day.date, Math.max(xpByDate.get(day.date) ?? 0, day.xp))
  }
  for (const day of remoteStats.heatmap) {
    xpByDate.set(day.date, Math.max(xpByDate.get(day.date) ?? 0, day.xp))
  }

  const lastActiveDate =
    remoteStats.lastActiveDate > localStats.lastActiveDate
      ? remoteStats.lastActiveDate
      : localStats.lastActiveDate

  const anchorDate =
    now ??
    (lastActiveDate
      ? new Date(`${lastActiveDate}T12:00:00`)
      : new Date())

  const heatmap = buildWindowedHeatmap(xpByDate, anchorDate)
  let heatmapTotalXp = 0
  for (const xp of xpByDate.values()) {
    heatmapTotalXp += xp
  }

  const localDayXp =
    localStats.lastActiveDate === lastActiveDate ? localStats.dailyXp : 0
  const remoteDayXp =
    remoteStats.lastActiveDate === lastActiveDate ? remoteStats.dailyXp : 0
  const heatmapDayXp = xpByDate.get(lastActiveDate) ?? 0
  const dailyXp = Math.max(localDayXp, remoteDayXp, heatmapDayXp)

  const totalXp = Math.max(
    localStats.totalXp,
    remoteStats.totalXp,
    heatmapTotalXp,
  )

  const streakFromLogs = computeStreakAnchored(mergedLogs, anchorDate)
  const localStreakIfCurrent =
    localStats.lastActiveDate === lastActiveDate ? localStats.streakDays : 0
  const remoteStreakIfCurrent =
    remoteStats.lastActiveDate === lastActiveDate ? remoteStats.streakDays : 0
  const streakDays = Math.max(
    streakFromLogs,
    localStreakIfCurrent,
    remoteStreakIfCurrent,
  )

  const currentCefr =
    CEFR_RANK[remoteStats.currentCefr] > CEFR_RANK[localStats.currentCefr]
      ? remoteStats.currentCefr
      : localStats.currentCefr

  return {
    id: primary.id || 'local-user',
    currentCefr,
    streakDays,
    dailyXp,
    dailyGoalXp: primary.dailyGoalXp || 50,
    totalXp,
    wordsLearned,
    wordsMastered,
    lastActiveDate,
    heatmap,
  }
}

/**
 * Pure, deterministic, and idempotent conflict-safe merge between local and
 * remote SyncSnapshots so offline study on Android and desktop never loses progress.
 */
export function mergeSyncSnapshots(
  local: SyncSnapshot,
  remote: SyncSnapshot,
  now?: Date,
): SyncSnapshot {
  const localExportedMs = parseTimestampMs(local.exportedAt)
  const remoteExportedMs = parseTimestampMs(remote.exportedAt)

  const cardMap = new Map<string, FSRSCardRecord>()
  for (const card of local.fsrsCards) {
    cardMap.set(card.lexemeId, card)
  }
  for (const card of remote.fsrsCards) {
    const existing = cardMap.get(card.lexemeId)
    cardMap.set(card.lexemeId, existing ? pickWinningCard(existing, card) : pickWinningCard(card, card))
  }
  const mergedCards = [...cardMap.values()].sort((a, b) =>
    a.lexemeId.localeCompare(b.lexemeId),
  )

  const mergedLogs = mergeReviewLogs(local.reviewLogs, remote.reviewLogs)
  const mergedMistakes = mergeMistakeLogs(local.mistakeLogs, remote.mistakeLogs)
  const mergedProgress = mergeLessonProgressRows(
    local.lessonProgress,
    remote.lessonProgress,
  )
  const mergedUserStats = mergeUserStats(
    local.userStats,
    remote.userStats,
    mergedCards,
    mergedLogs,
    localExportedMs,
    remoteExportedMs,
    now,
  )

  const mergedDailyQuests = mergeDailyQuests(local.dailyQuests, remote.dailyQuests)
  const mergedPairStats = mergeMinimalPairStatsMaps(
    local.minimalPairStats,
    remote.minimalPairStats,
  )
  const mergedEnEttStats = mergeDrillStats(local.enEttStats, remote.enEttStats)
  const mergedV2Stats = mergeDrillStats(local.v2Stats, remote.v2Stats)

  const mergedPreferences =
    remoteExportedMs > localExportedMs
      ? (remote.preferences ?? local.preferences)
      : (local.preferences ?? remote.preferences)

  return {
    version: Math.max(2, local.version, remote.version),
    exportedAt:
      maxIsoTimestamp(local.exportedAt, remote.exportedAt) ?? local.exportedAt,
    curriculumId: local.curriculumId ?? remote.curriculumId,
    units: local.units && local.units.length > 0 ? local.units : remote.units,
    lessonNodes:
      local.lessonNodes && local.lessonNodes.length > 0
        ? local.lessonNodes
        : remote.lessonNodes,
    minimalPairs:
      local.minimalPairs && local.minimalPairs.length > 0
        ? local.minimalPairs
        : remote.minimalPairs,
    lexemes: local.lexemes.length > 0 ? local.lexemes : remote.lexemes,
    fsrsCards: mergedCards,
    reviewLogs: mergedLogs,
    lessonProgress: mergedProgress,
    mistakeLogs: mergedMistakes,
    userStats: mergedUserStats,
    ...(mergedDailyQuests !== undefined ? { dailyQuests: mergedDailyQuests } : {}),
    ...(mergedPairStats !== undefined
      ? { minimalPairStats: mergedPairStats }
      : {}),
    ...(mergedEnEttStats !== undefined ? { enEttStats: mergedEnEttStats } : {}),
    ...(mergedV2Stats !== undefined ? { v2Stats: mergedV2Stats } : {}),
    ...(mergedPreferences !== undefined ? { preferences: mergedPreferences } : {}),
  }
}
