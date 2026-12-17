import {
  getNodeTotalSteps,
  resolveNodeStepsCompleted,
} from '../../core/exercises/exerciseEngine'
import {
  computeStreakFromReviewLogs,
  createInitialUserStats,
  createNewFsrsCardSync,
  getFsrsScheduler,
  toLocalDateKey,
} from '../../core/fsrs'
import type {
  CourseUnit,
  FSRSCardRecord,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
  MinimalPair,
  UserStats,
} from '../../core/types/domain'
import {
  MERGED_CURRICULUM_BUNDLE,
  MERGED_LEXEMES,
  MERGED_MINIMAL_PAIRS,
  MERGED_NODES,
  MERGED_UNITS,
} from '../curriculum/curriculumRegistry'
import { db } from '../db'

export const CURRICULUM_VERSION = '2026-phase3b-v1'

export const STARTER_BUNDLE = MERGED_CURRICULUM_BUNDLE

export const STARTER_UNITS: CourseUnit[] = MERGED_UNITS

export const STARTER_NODES: LessonNodeSpec[] = MERGED_NODES

export const STARTER_LEXEMES: Lexeme[] = MERGED_LEXEMES

export const STARTER_MINIMAL_PAIRS: MinimalPair[] = MERGED_MINIMAL_PAIRS

export const DEFAULT_USER_STATS: UserStats = createInitialUserStats()

let seedInFlight: Promise<void> | null = null

export function seedCurriculumIfNeeded(): Promise<void> {
  if (!seedInFlight) {
    seedInFlight = runSeedCurriculum().finally(() => {
      seedInFlight = null
    })
  }
  return seedInFlight
}

export const ensureSeedData = seedCurriculumIfNeeded

async function runSeedCurriculum(): Promise<void> {
  const now = new Date()
  const nowIso = now.toISOString()
  const todayKey = toLocalDateKey(now)

  const [metaVersion, unitCount, lexemeCount, statsRow, cardCount] =
    await Promise.all([
      db.metadata.get('curriculumVersion'),
      db.units.count(),
      db.lexemes.count(),
      db.userStats.get('local-user'),
      db.fsrsCards.count(),
    ])

  const curriculumUpToDate =
    metaVersion?.value === CURRICULUM_VERSION &&
    unitCount >= STARTER_UNITS.length &&
    lexemeCount >= STARTER_LEXEMES.length

  if (curriculumUpToDate && statsRow && cardCount > 0) {
    if (statsRow.lastActiveDate !== todayKey) {
      const logs = await db.reviewLogs.toArray()
      const streakDays = computeStreakFromReviewLogs(logs, now)
      await db.userStats.put({
        ...statsRow,
        streakDays,
        dailyXp: 0,
        lastActiveDate: todayKey,
      })
    }
    return
  }

  // Resolve async FSRS scheduler before opening the Dexie transaction.
  const scheduler = await getFsrsScheduler()

  await db.transaction(
    'rw',
    [
      db.units,
      db.lessonNodes,
      db.lexemes,
      db.minimalPairs,
      db.lessonProgress,
      db.fsrsCards,
      db.reviewLogs,
      db.userStats,
      db.metadata,
    ],
    async () => {
      if (!curriculumUpToDate) {
        await db.units.bulkPut(STARTER_UNITS)
        await db.lessonNodes.bulkPut(STARTER_NODES)
        await db.lexemes.bulkPut(STARTER_LEXEMES)
        await db.minimalPairs.bulkPut(STARTER_MINIMAL_PAIRS)
      }

      const existingProgress = await db.lessonProgress.toArray()
      const progressByNode = new Map(
        existingProgress.map((row) => [row.nodeId, row]),
      )

      // Migrate legacy Phase 0 node-1..node-6 progress and remove obsolete IDs.
      const legacyNodeMap: Record<string, string> = {
        'node-1': 'sec1-unit1-node1',
        'node-2': 'sec1-unit1-node2',
        'node-3': 'sec1-unit1-node3',
        'node-4': 'sec1-unit1-node4',
        'node-5': 'sec1-unit1-node5',
        'node-6': 'sec1-unit1-node6',
      }
      const legacyIdsToDelete: string[] = []
      const migratedProgress: LessonProgress[] = []
      for (const row of existingProgress) {
        const mappedId = legacyNodeMap[row.nodeId]
        if (!mappedId) continue
        legacyIdsToDelete.push(row.nodeId)
        if (!progressByNode.has(mappedId)) {
          const migrated: LessonProgress = { ...row, nodeId: mappedId }
          progressByNode.set(mappedId, migrated)
          migratedProgress.push(migrated)
        }
      }
      if (legacyIdsToDelete.length > 0) {
        await db.lessonProgress.bulkDelete(legacyIdsToDelete)
      }
      if (migratedProgress.length > 0) {
        await db.lessonProgress.bulkPut(migratedProgress)
      }

      const migratedStepRows: LessonProgress[] = []
      const nodeSpecById = new Map(STARTER_NODES.map((n) => [n.id, n]))
      for (const [nodeId, row] of progressByNode.entries()) {
        const spec = nodeSpecById.get(nodeId)
        if (!spec) continue
        const targetTotal = getNodeTotalSteps(spec.kind)
        const expectedSteps = resolveNodeStepsCompleted(row, spec.kind)
        if (
          row.totalSteps !== targetTotal ||
          row.stepsCompleted !== expectedSteps ||
          row.completedCount !== expectedSteps
        ) {
          const upgraded: LessonProgress = {
            ...row,
            totalSteps: targetTotal,
            stepsCompleted: expectedSteps,
            completedCount: expectedSteps,
          }
          progressByNode.set(nodeId, upgraded)
          migratedStepRows.push(upgraded)
        }
      }
      if (migratedStepRows.length > 0) {
        await db.lessonProgress.bulkPut(migratedStepRows)
      }

      const sec0HasAnyActiveOrCompleted = STARTER_NODES.some((node) => {
        if (!node.unitId.startsWith('sec0-')) return false
        const row = progressByNode.get(node.id)
        return row?.status === 'active' || row?.status === 'completed'
      })
      const sec1HasAnyActiveOrCompleted = STARTER_NODES.some((node) => {
        if (!node.unitId.startsWith('sec1-')) return false
        const row = progressByNode.get(node.id)
        return row?.status === 'active' || row?.status === 'completed'
      })

      const missingProgress: LessonProgress[] = []
      for (const node of STARTER_NODES) {
        if (progressByNode.has(node.id)) continue
        const isInitialActive =
          (!sec0HasAnyActiveOrCompleted && node.id === 'sec0-unit1-node1') ||
          (!sec1HasAnyActiveOrCompleted && node.id === 'sec1-unit1-node1')
        const targetTotal = getNodeTotalSteps(node.kind)
        missingProgress.push({
          nodeId: node.id,
          unitId: node.unitId,
          status: isInitialActive ? 'active' : 'locked',
          completedCount: 0,
          totalSteps: targetTotal,
          stepsCompleted: 0,
        })
      }
      if (missingProgress.length > 0) {
        await db.lessonProgress.bulkPut(missingProgress)
      }

      // Seed Unit 1's first 10 words so Anki mode is immediately playable on launch.
      const existingCards = await db.fsrsCards.toArray()
      const existingByLexeme = new Set(existingCards.map((c) => c.lexemeId))
      const unit1StarterTen = STARTER_LEXEMES.filter(
        (lex) => lex.unitId === 'sec1-unit1',
      ).slice(0, 10)

      const cardsToSeed: FSRSCardRecord[] = []
      if (existingCards.length === 0) {
        for (const lex of unit1StarterTen) {
          cardsToSeed.push(createNewFsrsCardSync(scheduler, lex.id, now))
        }
      } else if (!curriculumUpToDate) {
        for (const lex of unit1StarterTen) {
          if (!existingByLexeme.has(lex.id)) {
            cardsToSeed.push(createNewFsrsCardSync(scheduler, lex.id, now))
          }
        }
      }
      if (cardsToSeed.length > 0) {
        await db.fsrsCards.bulkPut(cardsToSeed)
      }

      const existingStats = await db.userStats.get('local-user')
      if (!existingStats) {
        await db.userStats.put(createInitialUserStats(now))
      } else {
        const [allCards, allLogs] = await Promise.all([
          db.fsrsCards.toArray(),
          db.reviewLogs.toArray(),
        ])
        const wordsLearned = allCards.filter((c) => c.reps > 0).length
        const wordsMastered = allCards.filter((c) => c.bucket === 'mastered').length
        const isSameDay = existingStats.lastActiveDate === todayKey
        const nextStreak = isSameDay
          ? existingStats.streakDays
          : computeStreakFromReviewLogs(allLogs, now)
        await db.userStats.put({
          ...existingStats,
          streakDays: nextStreak,
          dailyXp: isSameDay ? existingStats.dailyXp : 0,
          lastActiveDate: todayKey,
          wordsLearned,
          wordsMastered,
        })
      }

      await db.metadata.put({
        key: 'curriculumVersion',
        value: CURRICULUM_VERSION,
        updatedAt: nowIso,
      })
    },
  )
}
