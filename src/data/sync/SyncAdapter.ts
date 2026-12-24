import { reconcileLessonProgress } from '../../core/exercises/exerciseEngine'
import {
  computeMasteryBucket,
  computeStrengthPercent,
  createInitialUserStats,
} from '../../core/fsrs'
import { DAILY_QUEST_XP_KEY_PREFIX } from '../../core/fsrs/questsEngine'
import { MINIMAL_PAIR_STATS_META_KEY, parseMinimalPairStats } from '../../core/minimalPairs/minimalPairsService'
import type { MinimalPairStatsMap } from '../../core/minimalPairs/minimalPairsEngine'
import type {
  CourseUnit,
  DailyQuestActivity,
  EnEttStats,
  FSRSCardRecord,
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
import {
  MERGED_CURRICULUM_BUNDLE,
  MERGED_LEXEMES,
  MERGED_MINIMAL_PAIRS,
  MERGED_NODES,
  MERGED_UNITS,
} from '../curriculum/curriculumRegistry'
import { db } from '../db'
import { useAppStore } from '../stores/useAppStore'
import { getSupabaseClient } from './supabaseClient'
import { mergeSyncSnapshots, type SyncSnapshot } from './syncMerge'

export type { SyncSnapshot } from './syncMerge'

export const EN_ETT_STATS_META_KEY = 'enEttStats'
export const V2_STATS_META_KEY = 'v2Stats'

export interface SyncAdapter {
  readonly kind: 'local' | 'supabase'
  exportSnapshot(options?: { includeCurriculum?: boolean }): Promise<SyncSnapshot>
  importSnapshot(snapshot: SyncSnapshot): Promise<void>
  pushToRemote?(snapshotOverride?: SyncSnapshot): Promise<void>
  pullFromRemote?(): Promise<SyncSnapshot | null>
  syncMerged?(): Promise<{ mergedAt: string; hadRemote: boolean }>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidDateString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))
}

function normalizeImportedCard(raw: Record<string, unknown>): FSRSCardRecord | null {
  if (
    typeof raw.id !== 'string' ||
    raw.id.length === 0 ||
    typeof raw.lexemeId !== 'string' ||
    raw.lexemeId.length === 0 ||
    !isValidDateString(raw.due) ||
    !isFiniteNonNegative(raw.stability) ||
    !isFiniteNonNegative(raw.difficulty) ||
    !isFiniteNonNegative(raw.reps) ||
    !isFiniteNonNegative(raw.lapses)
  ) {
    return null
  }
  const stateNum = typeof raw.state === 'number' ? raw.state : 0
  const state = (
    stateNum === 0 || stateNum === 1 || stateNum === 2 || stateNum === 3
      ? stateNum
      : 0
  ) as 0 | 1 | 2 | 3
  const weakScore = isFiniteNonNegative(raw.weakScore) ? raw.weakScore : 0
  const stabilityFast = isFiniteNonNegative(raw.stabilityFast)
    ? raw.stabilityFast
    : raw.stability
  const learningStep = isFiniteNonNegative(raw.learningStep) ? raw.learningStep : 0
  const lastReview = isValidDateString(raw.lastReview) ? raw.lastReview : undefined
  const lastErrorAt = isValidDateString(raw.lastErrorAt) ? raw.lastErrorAt : undefined

  return {
    id: raw.id,
    lexemeId: raw.lexemeId,
    due: raw.due,
    stability: raw.stability,
    stabilityFast,
    difficulty: raw.difficulty,
    elapsedDays: isFiniteNonNegative(raw.elapsedDays) ? raw.elapsedDays : 0,
    scheduledDays: isFiniteNonNegative(raw.scheduledDays) ? raw.scheduledDays : 0,
    reps: raw.reps,
    lapses: raw.lapses,
    learningStep,
    state,
    lastReview,
    bucket: computeMasteryBucket(
      state,
      raw.reps,
      raw.lapses,
      raw.stability,
      weakScore,
    ),
    strengthPercent: isFiniteNonNegative(raw.strengthPercent)
      ? Math.min(100, raw.strengthPercent)
      : computeStrengthPercent(
          state,
          raw.reps,
          raw.lapses,
          raw.stability,
          weakScore,
        ),
    weakScore,
    lastErrorAt,
  }
}

function normalizeImportedLexeme(raw: Record<string, unknown>): Lexeme | null {
  const sv =
    typeof raw.sv === 'string'
      ? raw.sv
      : typeof raw.swedish === 'string'
        ? raw.swedish
        : null
  const en =
    typeof raw.en === 'string'
      ? raw.en
      : typeof raw.english === 'string'
        ? raw.english
        : null
  if (
    typeof raw.id !== 'string' ||
    !sv ||
    !en ||
    typeof raw.unitId !== 'string'
  ) {
    return null
  }
  const pos =
    typeof raw.partOfSpeech === 'string'
      ? (raw.partOfSpeech as Lexeme['partOfSpeech'])
      : 'other'
  const gender =
    raw.gender === 'en' || raw.gender === 'ett' ? raw.gender : null
  const cefr =
    raw.cefr === 'A0' ||
    raw.cefr === 'A1' ||
    raw.cefr === 'A2' ||
    raw.cefr === 'B1'
      ? raw.cefr
      : 'A1'

  return {
    id: raw.id,
    sv,
    en,
    ...(typeof raw.ru === 'string' && raw.ru.trim() ? { ru: raw.ru } : {}),
    partOfSpeech: pos,
    gender,
    cefr,
    inflections: isRecord(raw.inflections)
      ? (raw.inflections as Lexeme['inflections'])
      : {},
    ipa: typeof raw.ipa === 'string' ? raw.ipa : '',
    frequencyRank:
      typeof raw.frequencyRank === 'number' ? raw.frequencyRank : 999,
    unitId: raw.unitId,
    audioFile:
      typeof raw.audioFile === 'string' ? raw.audioFile : `${raw.id}.mp3`,
    distractors: Array.isArray(raw.distractors)
      ? raw.distractors.filter((d): d is string => typeof d === 'string')
      : [],
    chunks: Array.isArray(raw.chunks)
      ? (raw.chunks as Lexeme['chunks'])
      : [],
  }
}

function normalizeDrillStats<T extends EnEttStats | V2Stats>(
  raw: unknown,
): T | undefined {
  if (!isRecord(raw)) return undefined
  if (
    !isFiniteNonNegative(raw.totalRounds) &&
    !isFiniteNonNegative(raw.bestScore) &&
    !isFiniteNonNegative(raw.totalAttempts)
  ) {
    return undefined
  }
  return {
    totalRounds: isFiniteNonNegative(raw.totalRounds) ? Math.floor(raw.totalRounds) : 0,
    bestScore: isFiniteNonNegative(raw.bestScore) ? Math.floor(raw.bestScore) : 0,
    bestAccuracy: isFiniteNonNegative(raw.bestAccuracy)
      ? Math.min(100, Math.round(raw.bestAccuracy))
      : 0,
    totalCorrect: isFiniteNonNegative(raw.totalCorrect)
      ? Math.floor(raw.totalCorrect)
      : 0,
    totalAttempts: isFiniteNonNegative(raw.totalAttempts)
      ? Math.floor(raw.totalAttempts)
      : 0,
    lastPracticedAt: isValidDateString(raw.lastPracticedAt)
      ? raw.lastPracticedAt
      : '',
  } as T
}

function normalizeDailyQuests(
  raw: unknown,
): Record<string, DailyQuestActivity> | undefined {
  if (!isRecord(raw)) return undefined
  const out: Record<string, DailyQuestActivity> = {}
  for (const [dateKey, val] of Object.entries(raw)) {
    if (!isRecord(val) || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue
    out[dateKey] = {
      dateKey,
      lessonStepsToday: isFiniteNonNegative(val.lessonStepsToday)
        ? Math.floor(val.lessonStepsToday)
        : 0,
      flashcardsToday: isFiniteNonNegative(val.flashcardsToday)
        ? Math.floor(val.flashcardsToday)
        : 0,
      minimalPairsRoundsToday: isFiniteNonNegative(val.minimalPairsRoundsToday)
        ? Math.floor(val.minimalPairsRoundsToday)
        : 0,
      reviewItemsToday: isFiniteNonNegative(val.reviewItemsToday)
        ? Math.floor(val.reviewItemsToday)
        : 0,
    }
  }
  return out
}

function normalizePreferences(raw: unknown): SyncedPreferences | undefined {
  if (!isRecord(raw)) return undefined
  const theme = raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'dark'
  const language = raw.language === 'ru' || raw.language === 'en' ? raw.language : 'en'
  const activeSectionId =
    raw.activeSectionId === 'sec0' ||
    raw.activeSectionId === 'sec1' ||
    raw.activeSectionId === 'sec2'
      ? raw.activeSectionId
      : undefined
  return {
    theme,
    language,
    hapticsEnabled:
      typeof raw.hapticsEnabled === 'boolean' ? raw.hapticsEnabled : true,
    sfxEnabled: typeof raw.sfxEnabled === 'boolean' ? raw.sfxEnabled : true,
    ...(activeSectionId ? { activeSectionId } : {}),
    exploreMode: typeof raw.exploreMode === 'boolean' ? raw.exploreMode : false,
  }
}

export function validateSyncSnapshot(input: unknown): SyncSnapshot {
  if (!isRecord(input)) {
    throw new Error('Backup file must contain a JSON object.')
  }
  if (typeof input.version !== 'number' || (input.version !== 1 && input.version !== 2)) {
    throw new Error('Unsupported backup version. Expected version 1 or 2.')
  }
  if (!isValidDateString(input.exportedAt)) {
    throw new Error('Backup is missing a valid exportedAt timestamp.')
  }
  if (
    !Array.isArray(input.fsrsCards) ||
    !Array.isArray(input.reviewLogs) ||
    !Array.isArray(input.lessonProgress)
  ) {
    throw new Error(
      'Backup is missing required progress arrays (fsrsCards, reviewLogs, lessonProgress).',
    )
  }

  const lexemes: Lexeme[] = []
  if (Array.isArray(input.lexemes)) {
    for (const item of input.lexemes) {
      if (!isRecord(item)) continue
      const normalized = normalizeImportedLexeme(item)
      if (normalized) lexemes.push(normalized)
    }
  }

  const fsrsCards: FSRSCardRecord[] = []
  for (const item of input.fsrsCards) {
    if (!isRecord(item)) {
      throw new Error('Invalid entry inside fsrsCards.')
    }
    const normalized = normalizeImportedCard(item)
    if (!normalized) {
      throw new Error('Backup contains malformed FSRS card data.')
    }
    fsrsCards.push(normalized)
  }

  const reviewLogs: ReviewLogRecord[] = []
  for (const item of input.reviewLogs) {
    if (
      !isRecord(item) ||
      typeof item.cardId !== 'string' ||
      typeof item.lexemeId !== 'string' ||
      !isValidDateString(item.reviewedAt)
    ) {
      throw new Error('Backup contains malformed review log data.')
    }
    const ratingNum = typeof item.rating === 'number' ? item.rating : 3
    const stateNum = typeof item.state === 'number' ? item.state : 1
    reviewLogs.push({
      id: typeof item.id === 'number' ? item.id : undefined,
      cardId: item.cardId,
      lexemeId: item.lexemeId,
      rating: (ratingNum >= 1 && ratingNum <= 4 ? ratingNum : 3) as 1 | 2 | 3 | 4,
      state: (stateNum >= 0 && stateNum <= 3 ? stateNum : 1) as 0 | 1 | 2 | 3,
      due: isValidDateString(item.due) ? item.due : item.reviewedAt,
      stability: isFiniteNonNegative(item.stability) ? item.stability : 0,
      difficulty: isFiniteNonNegative(item.difficulty) ? item.difficulty : 5,
      reviewedAt: item.reviewedAt,
    })
  }

  const lessonProgress: LessonProgress[] = []
  for (const item of input.lessonProgress) {
    if (
      !isRecord(item) ||
      typeof item.nodeId !== 'string' ||
      item.nodeId.length === 0 ||
      typeof item.unitId !== 'string' ||
      item.unitId.length === 0
    ) {
      throw new Error('Backup contains malformed lesson progress data.')
    }
    const status =
      item.status === 'completed' ||
      item.status === 'active' ||
      item.status === 'locked'
        ? item.status
        : 'locked'
    lessonProgress.push({
      nodeId: item.nodeId,
      unitId: item.unitId,
      status,
      completedCount: isFiniteNonNegative(item.completedCount)
        ? item.completedCount
        : 0,
      totalSteps:
        isFiniteNonNegative(item.totalSteps) && item.totalSteps >= 1
          ? item.totalSteps
          : 4,
      stepsCompleted: isFiniteNonNegative(item.stepsCompleted)
        ? item.stepsCompleted
        : undefined,
      lastCompletedAt: isValidDateString(item.lastCompletedAt)
        ? item.lastCompletedAt
        : undefined,
    })
  }

  const mistakeLogs: MistakeLogRecord[] = []
  if (Array.isArray(input.mistakeLogs)) {
    for (const item of input.mistakeLogs) {
      if (
        !isRecord(item) ||
        typeof item.lexemeId !== 'string' ||
        !isValidDateString(item.createdAt)
      ) {
        continue
      }
      const source =
        item.source === 'lesson' ||
        item.source === 'flashcard' ||
        item.source === 'weak_drill'
          ? item.source
          : 'flashcard'
      mistakeLogs.push({
        id: typeof item.id === 'number' ? item.id : undefined,
        lexemeId: item.lexemeId,
        source,
        hintsUsed: Boolean(item.hintsUsed),
        createdAt: item.createdAt,
      })
    }
  }

  let userStats: UserStats | null = null
  if (isRecord(input.userStats)) {
    const base = createInitialUserStats()
    const rawStats = input.userStats
    const wordsMastered = isFiniteNonNegative(rawStats.wordsMastered)
      ? rawStats.wordsMastered
      : fsrsCards.filter((c) => c.bucket === 'mastered').length

    let heatmap = base.heatmap
    if (Array.isArray(rawStats.heatmap) && rawStats.heatmap.length > 0) {
      const validHeatmap: UserStats['heatmap'] = []
      let heatmapValid = true
      for (const slot of rawStats.heatmap) {
        if (
          !isRecord(slot) ||
          typeof slot.date !== 'string' ||
          !isFiniteNonNegative(slot.xp)
        ) {
          heatmapValid = false
          break
        }
        const lvl =
          slot.level === 0 ||
          slot.level === 1 ||
          slot.level === 2 ||
          slot.level === 3 ||
          slot.level === 4
            ? slot.level
            : 0
        validHeatmap.push({ date: slot.date, xp: slot.xp, level: lvl })
      }
      if (heatmapValid) {
        heatmap = validHeatmap
      }
    }

    userStats = {
      id: typeof rawStats.id === 'string' && rawStats.id ? rawStats.id : 'local-user',
      currentCefr:
        rawStats.currentCefr === 'A0' ||
        rawStats.currentCefr === 'A1' ||
        rawStats.currentCefr === 'A2' ||
        rawStats.currentCefr === 'B1'
          ? rawStats.currentCefr
          : base.currentCefr,
      streakDays: isFiniteNonNegative(rawStats.streakDays)
        ? rawStats.streakDays
        : 0,
      dailyXp: isFiniteNonNegative(rawStats.dailyXp) ? rawStats.dailyXp : 0,
      dailyGoalXp:
        isFiniteNonNegative(rawStats.dailyGoalXp) && rawStats.dailyGoalXp > 0
          ? rawStats.dailyGoalXp
          : 50,
      totalXp: isFiniteNonNegative(rawStats.totalXp) ? rawStats.totalXp : 0,
      wordsLearned: isFiniteNonNegative(rawStats.wordsLearned)
        ? rawStats.wordsLearned
        : fsrsCards.filter((c) => c.reps > 0).length,
      wordsMastered,
      lastActiveDate:
        typeof rawStats.lastActiveDate === 'string' && rawStats.lastActiveDate
          ? rawStats.lastActiveDate
          : base.lastActiveDate,
      heatmap,
    }
  }

  let units: CourseUnit[] | undefined
  if (input.units !== undefined) {
    if (!Array.isArray(input.units)) {
      throw new Error('Backup units must be an array.')
    }
    for (const unit of input.units) {
      if (!isRecord(unit) || typeof unit.id !== 'string' || typeof unit.title !== 'string') {
        throw new Error('Backup contains malformed course unit data.')
      }
    }
    units = input.units as CourseUnit[]
  }

  let lessonNodes: LessonNodeSpec[] | undefined
  if (input.lessonNodes !== undefined) {
    if (!Array.isArray(input.lessonNodes)) {
      throw new Error('Backup lessonNodes must be an array.')
    }
    for (const node of input.lessonNodes) {
      if (!isRecord(node) || typeof node.id !== 'string' || typeof node.unitId !== 'string') {
        throw new Error('Backup contains malformed lesson node data.')
      }
    }
    lessonNodes = input.lessonNodes as LessonNodeSpec[]
  }

  let minimalPairs: MinimalPair[] | undefined
  if (input.minimalPairs !== undefined) {
    if (!Array.isArray(input.minimalPairs)) {
      throw new Error('Backup minimalPairs must be an array.')
    }
    for (const pair of input.minimalPairs) {
      if (!isRecord(pair) || typeof pair.id !== 'string' || typeof pair.unitId !== 'string') {
        throw new Error('Backup contains malformed minimal pair data.')
      }
    }
    minimalPairs = input.minimalPairs as MinimalPair[]
  }

  const dailyQuests = normalizeDailyQuests(input.dailyQuests)
  const minimalPairStats: MinimalPairStatsMap | undefined = isRecord(input.minimalPairStats)
    ? parseMinimalPairStats(JSON.stringify(input.minimalPairStats))
    : undefined
  const enEttStats = normalizeDrillStats<EnEttStats>(input.enEttStats)
  const v2Stats = normalizeDrillStats<V2Stats>(input.v2Stats)
  const preferences = normalizePreferences(input.preferences)

  return {
    version: input.version,
    exportedAt: input.exportedAt,
    curriculumId:
      typeof input.curriculumId === 'string' ? input.curriculumId : undefined,
    units,
    lessonNodes,
    minimalPairs,
    lexemes,
    fsrsCards,
    reviewLogs,
    lessonProgress,
    mistakeLogs,
    userStats,
    ...(dailyQuests !== undefined ? { dailyQuests } : {}),
    ...(minimalPairStats !== undefined ? { minimalPairStats } : {}),
    ...(enEttStats !== undefined ? { enEttStats } : {}),
    ...(v2Stats !== undefined ? { v2Stats } : {}),
    ...(preferences !== undefined ? { preferences } : {}),
  }
}

function parseJsonSafe<T>(rawValue: string | undefined): T | undefined {
  if (!rawValue) return undefined
  try {
    return JSON.parse(rawValue) as T
  } catch {
    return undefined
  }
}

export function stripCurriculumForCloud(snapshot: SyncSnapshot): SyncSnapshot {
  return {
    ...snapshot,
    units: undefined,
    lessonNodes: undefined,
    minimalPairs: undefined,
    lexemes: [],
  }
}

export class LocalOnlySyncAdapter implements SyncAdapter {
  readonly kind = 'local' as const

  async exportSnapshot(
    options: { includeCurriculum?: boolean } = {},
  ): Promise<SyncSnapshot> {
    const includeCurriculum = options.includeCurriculum ?? true

    const [
      units,
      lessonNodes,
      minimalPairs,
      lexemes,
      fsrsCards,
      reviewLogs,
      lessonProgress,
      mistakeLogs,
      userStats,
      metadataRows,
    ] = await Promise.all([
      includeCurriculum ? db.units.toArray() : Promise.resolve(undefined),
      includeCurriculum ? db.lessonNodes.toArray() : Promise.resolve(undefined),
      includeCurriculum ? db.minimalPairs.toArray() : Promise.resolve(undefined),
      includeCurriculum ? db.lexemes.toArray() : Promise.resolve([] as Lexeme[]),
      db.fsrsCards.toArray(),
      db.reviewLogs.toArray(),
      db.lessonProgress.toArray(),
      db.mistakeLogs.toArray(),
      db.userStats.get('local-user'),
      db.metadata.toArray(),
    ])

    const dailyQuests: Record<string, DailyQuestActivity> = {}
    let minimalPairStats: MinimalPairStatsMap | undefined
    let enEttStats: EnEttStats | undefined
    let v2Stats: V2Stats | undefined

    for (const row of metadataRows) {
      if (row.key.startsWith(DAILY_QUEST_XP_KEY_PREFIX)) {
        const dateKey = row.key.slice(DAILY_QUEST_XP_KEY_PREFIX.length)
        const parsed = parseJsonSafe<DailyQuestActivity>(row.value)
        if (parsed && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
          dailyQuests[dateKey] = parsed
        }
      } else if (row.key === MINIMAL_PAIR_STATS_META_KEY) {
        minimalPairStats = parseMinimalPairStats(row.value)
      } else if (row.key === EN_ETT_STATS_META_KEY) {
        enEttStats = normalizeDrillStats<EnEttStats>(parseJsonSafe(row.value))
      } else if (row.key === V2_STATS_META_KEY) {
        v2Stats = normalizeDrillStats<V2Stats>(parseJsonSafe(row.value))
      }
    }

    const appState = useAppStore.getState()
    const preferences: SyncedPreferences = {
      theme: appState.theme,
      language: appState.language,
      hapticsEnabled: appState.hapticsEnabled,
      sfxEnabled: appState.sfxEnabled,
      activeSectionId: appState.activeSectionId,
      exploreMode: appState.exploreMode,
    }

    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      curriculumId: MERGED_CURRICULUM_BUNDLE.curriculumId,
      ...(units ? { units } : {}),
      ...(lessonNodes ? { lessonNodes } : {}),
      ...(minimalPairs ? { minimalPairs } : {}),
      lexemes,
      fsrsCards,
      reviewLogs,
      lessonProgress,
      mistakeLogs,
      userStats: userStats ?? null,
      dailyQuests,
      ...(minimalPairStats ? { minimalPairStats } : {}),
      ...(enEttStats ? { enEttStats } : {}),
      ...(v2Stats ? { v2Stats } : {}),
      preferences,
    }
  }

  async importSnapshot(rawSnapshot: SyncSnapshot): Promise<void> {
    const snapshot = validateSyncSnapshot(rawSnapshot)
    const nowIso = new Date().toISOString()

    await db.transaction(
      'rw',
      [
        db.units,
        db.lessonNodes,
        db.minimalPairs,
        db.lexemes,
        db.fsrsCards,
        db.reviewLogs,
        db.lessonProgress,
        db.mistakeLogs,
        db.userStats,
        db.metadata,
      ],
      async () => {
        if (snapshot.units && snapshot.units.length > 0) {
          await db.units.bulkPut(snapshot.units)
        }
        await db.units.bulkPut(MERGED_UNITS)

        if (snapshot.lessonNodes && snapshot.lessonNodes.length > 0) {
          await db.lessonNodes.bulkPut(snapshot.lessonNodes)
        }
        await db.lessonNodes.bulkPut(MERGED_NODES)

        if (snapshot.minimalPairs && snapshot.minimalPairs.length > 0) {
          await db.minimalPairs.bulkPut(snapshot.minimalPairs)
        }
        await db.minimalPairs.bulkPut(MERGED_MINIMAL_PAIRS)

        if (snapshot.lexemes.length > 0 && snapshot.version >= 2) {
          await db.lexemes.bulkPut(snapshot.lexemes)
        }
        await db.lexemes.bulkPut(MERGED_LEXEMES)

        await db.fsrsCards.clear()
        if (snapshot.fsrsCards.length > 0) {
          await db.fsrsCards.bulkPut(snapshot.fsrsCards)
        }

        await db.reviewLogs.clear()
        if (snapshot.reviewLogs.length > 0) {
          await db.reviewLogs.bulkPut(snapshot.reviewLogs)
        }

        await db.mistakeLogs.clear()
        if (snapshot.mistakeLogs && snapshot.mistakeLogs.length > 0) {
          await db.mistakeLogs.bulkPut(snapshot.mistakeLogs)
        }

        if (snapshot.lessonProgress.length > 0) {
          const legacyNodeMap: Record<string, string> = {
            'node-1': 'sec1-unit1-node1',
            'node-2': 'sec1-unit1-node2',
            'node-3': 'sec1-unit1-node3',
            'node-4': 'sec1-unit1-node4',
            'node-5': 'sec1-unit1-node5',
            'node-6': 'sec1-unit1-node6',
          }
          const normalizedProgress = snapshot.lessonProgress.map((row) => ({
            ...row,
            nodeId: legacyNodeMap[row.nodeId] ?? row.nodeId,
          }))
          if (snapshot.version >= 2) {
            await db.lessonProgress.clear()
          }
          const reconciled = reconcileLessonProgress(
            normalizedProgress,
            MERGED_UNITS,
            MERGED_NODES,
          )
          const reconciledMap = new Map(
            normalizedProgress.map((row) => [row.nodeId, row]),
          )
          for (const delId of reconciled.deleteIds) {
            reconciledMap.delete(delId)
          }
          for (const upRow of reconciled.upsertRows) {
            reconciledMap.set(upRow.nodeId, upRow)
          }
          await db.lessonProgress.bulkPut([...reconciledMap.values()])
        }

        if (snapshot.userStats) {
          await db.userStats.put(snapshot.userStats)
        }

        const metaUpdates: Array<{ key: string; value: string; updatedAt: string }> = []
        if (snapshot.dailyQuests) {
          for (const [dateKey, activity] of Object.entries(snapshot.dailyQuests)) {
            metaUpdates.push({
              key: `${DAILY_QUEST_XP_KEY_PREFIX}${dateKey}`,
              value: JSON.stringify(activity),
              updatedAt: nowIso,
            })
          }
        }
        if (snapshot.minimalPairStats) {
          metaUpdates.push({
            key: MINIMAL_PAIR_STATS_META_KEY,
            value: JSON.stringify(snapshot.minimalPairStats),
            updatedAt: nowIso,
          })
        }
        if (snapshot.enEttStats) {
          metaUpdates.push({
            key: EN_ETT_STATS_META_KEY,
            value: JSON.stringify(snapshot.enEttStats),
            updatedAt: nowIso,
          })
        }
        if (snapshot.v2Stats) {
          metaUpdates.push({
            key: V2_STATS_META_KEY,
            value: JSON.stringify(snapshot.v2Stats),
            updatedAt: nowIso,
          })
        }
        if (metaUpdates.length > 0) {
          await db.metadata.bulkPut(metaUpdates)
        }
      },
    )

    if (snapshot.preferences) {
      const store = useAppStore.getState()
      store.setTheme(snapshot.preferences.theme)
      store.setLanguage(snapshot.preferences.language)
      store.setHapticsEnabled(snapshot.preferences.hapticsEnabled)
      store.setSfxEnabled(snapshot.preferences.sfxEnabled)
      if (snapshot.preferences.activeSectionId) {
        store.setActiveSectionId(snapshot.preferences.activeSectionId)
      }
      store.setExploreMode(snapshot.preferences.exploreMode)
    }
  }
}

export class SupabaseSyncAdapter implements SyncAdapter {
  readonly kind = 'supabase' as const
  private readonly localAdapter = new LocalOnlySyncAdapter()

  async exportSnapshot(
    options?: { includeCurriculum?: boolean },
  ): Promise<SyncSnapshot> {
    return this.localAdapter.exportSnapshot(options)
  }

  async importSnapshot(snapshot: SyncSnapshot): Promise<void> {
    return this.localAdapter.importSnapshot(snapshot)
  }

  async pullFromRemote(): Promise<SyncSnapshot | null> {
    const client = getSupabaseClient()
    if (!client) {
      throw new Error('Supabase cloud sync is not configured.')
    }
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser()
    if (authError) throw new Error(authError.message)
    if (!user) throw new Error('Not signed in to Cloud Sync.')

    const { data, error } = await client
      .from('user_sync_state')
      .select('snapshot')
      .eq('user_id', user.id)
      .maybeSingle()

    if (error) {
      throw new Error(error.message)
    }
    if (!data || !data.snapshot) {
      return null
    }
    return validateSyncSnapshot(data.snapshot)
  }

  async pushToRemote(snapshotOverride?: SyncSnapshot): Promise<void> {
    const client = getSupabaseClient()
    if (!client) {
      throw new Error('Supabase cloud sync is not configured.')
    }
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser()
    if (authError) throw new Error(authError.message)
    if (!user) throw new Error('Not signed in to Cloud Sync.')

    const rawSnapshot =
      snapshotOverride ??
      (await this.localAdapter.exportSnapshot({ includeCurriculum: false }))
    const cloudPayload = stripCurriculumForCloud(rawSnapshot)

    const { error } = await client.from('user_sync_state').upsert(
      {
        user_id: user.id,
        snapshot: cloudPayload,
        client_exported_at: cloudPayload.exportedAt,
      },
      { onConflict: 'user_id' },
    )
    if (error) {
      throw new Error(error.message)
    }
  }

  async syncMerged(): Promise<{ mergedAt: string; hadRemote: boolean }> {
    const [localCompact, remote] = await Promise.all([
      this.localAdapter.exportSnapshot({ includeCurriculum: false }),
      this.pullFromRemote(),
    ])

    if (!remote) {
      await this.pushToRemote(localCompact)
      return { mergedAt: new Date().toISOString(), hadRemote: false }
    }

    const merged = mergeSyncSnapshots(localCompact, remote, new Date())
    await this.localAdapter.importSnapshot(merged)
    await this.pushToRemote(merged)
    return { mergedAt: new Date().toISOString(), hadRemote: true }
  }
}

export const localSyncAdapter = new LocalOnlySyncAdapter()
export const supabaseSyncAdapter = new SupabaseSyncAdapter()
export const syncAdapter: SyncAdapter = localSyncAdapter
