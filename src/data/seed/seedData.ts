import {
  reconcileLessonProgress,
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

export const CURRICULUM_VERSION = '2026-phase4_2_5-v1'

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
      const { deleteIds, upsertRows } = reconcileLessonProgress(
        existingProgress,
        STARTER_UNITS,
        STARTER_NODES,
      )
      if (deleteIds.length > 0) {
        await db.lessonProgress.bulkDelete(deleteIds)
      }
      if (upsertRows.length > 0) {
        await db.lessonProgress.bulkPut(upsertRows)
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
