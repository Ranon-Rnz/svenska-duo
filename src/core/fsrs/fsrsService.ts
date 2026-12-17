import { State } from 'ts-fsrs'
import type {
  FSRSCardRecord,
  FsrsRatingKey,
  HeatmapDay,
  Lexeme,
  ReviewLogRecord,
  UserStats,
} from '../../core/types/domain'
import { db } from '../../data/db'
import {
  computeMasteryBucket,
  createNewFsrsCardSync,
  getFsrsScheduler,
  getMemoryStrengthWithScheduler,
  isCardDue,
  rateCardWithScheduler,
} from './fsrsEngine'

const XP_BY_RATING: Record<FsrsRatingKey, number> = {
  again: 5,
  hard: 8,
  good: 10,
  easy: 12,
}

export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function buildEmptyHeatmap(anchorDate: Date = new Date()): HeatmapDay[] {
  const days: HeatmapDay[] = []
  const cursor = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate(),
  )
  cursor.setDate(cursor.getDate() - 48)
  for (let i = 0; i < 49; i += 1) {
    days.push({
      date: toLocalDateKey(cursor),
      xp: 0,
      level: 0,
    })
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

function xpToHeatmapLevel(xp: number): 0 | 1 | 2 | 3 | 4 {
  if (xp <= 0) return 0
  if (xp < 15) return 1
  if (xp < 30) return 2
  if (xp < 50) return 3
  return 4
}

export function createInitialUserStats(now: Date = new Date()): UserStats {
  return {
    id: 'local-user',
    currentCefr: 'A1',
    streakDays: 0,
    dailyXp: 0,
    dailyGoalXp: 50,
    totalXp: 0,
    wordsLearned: 0,
    wordsMastered: 0,
    lastActiveDate: toLocalDateKey(now),
    heatmap: buildEmptyHeatmap(now),
  }
}

export function computeStreakFromReviewLogs(
  logs: Pick<ReviewLogRecord, 'reviewedAt'>[],
  now: Date = new Date(),
): number {
  if (logs.length === 0) return 0
  const activeDates = new Set<string>()
  for (const log of logs) {
    const parsed = new Date(log.reviewedAt)
    if (!Number.isNaN(parsed.getTime())) {
      activeDates.add(toLocalDateKey(parsed))
    }
  }
  const todayKey = toLocalDateKey(now)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const yesterdayKey = toLocalDateKey(yesterday)

  let cursor: Date | null = null
  if (activeDates.has(todayKey)) {
    cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  } else if (activeDates.has(yesterdayKey)) {
    cursor = yesterday
  } else {
    return 0
  }

  let streak = 0
  while (activeDates.has(toLocalDateKey(cursor))) {
    streak += 1
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1)
  }
  return streak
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

  const base = buildEmptyHeatmap(now)
  return base.map((slot) => {
    const xp = byDate.get(slot.date) ?? 0
    return {
      date: slot.date,
      xp,
      level: xpToHeatmapLevel(xp),
    }
  })
}

export interface SubmitReviewResult {
  card: FSRSCardRecord
  log: ReviewLogRecord
  xpEarned: number
  userStats: UserStats
}

export async function submitReview(
  lexemeId: string,
  rating: FsrsRatingKey,
  now: Date = new Date(),
): Promise<SubmitReviewResult> {
  // Initialize scheduler outside the Dexie transaction to avoid TransactionInactiveError.
  const scheduler = await getFsrsScheduler()
  const nowIso = now.toISOString()
  const todayKey = toLocalDateKey(now)
  const xpEarned = XP_BY_RATING[rating]

  return db.transaction(
    'rw',
    db.fsrsCards,
    db.reviewLogs,
    db.mistakeLogs,
    db.userStats,
    async () => {
      const existingCard =
        (await db.fsrsCards.where('lexemeId').equals(lexemeId).first()) ??
        createNewFsrsCardSync(scheduler, lexemeId, now)

      const nextWeakScore =
        rating === 'again'
          ? (existingCard.weakScore ?? 0) + 1
          : rating === 'good' || rating === 'easy'
            ? Math.max(0, (existingCard.weakScore ?? 0) - 1)
            : (existingCard.weakScore ?? 0)

      const nextLastErrorAt =
        rating === 'again' ? nowIso : existingCard.lastErrorAt

      const { card: nextCard, log } = rateCardWithScheduler(
        scheduler,
        existingCard,
        rating,
        now,
        {
          weakScore: nextWeakScore,
          lastErrorAt: nextLastErrorAt,
        },
      )

      await db.fsrsCards.put(nextCard)
      const insertedId = await db.reviewLogs.add(log)
      log.id = typeof insertedId === 'number' ? insertedId : undefined

      if (rating === 'again') {
        await db.mistakeLogs.add({
          lexemeId,
          source: 'flashcard',
          hintsUsed: false,
          createdAt: nowIso,
        })
      }

      const [allCards, allLogs, currentStats] = await Promise.all([
        db.fsrsCards.toArray(),
        db.reviewLogs.toArray(),
        db.userStats.get('local-user'),
      ])

      const baseStats = currentStats ?? createInitialUserStats(now)
      const isSameDay = baseStats.lastActiveDate === todayKey
      const nextDailyXp = isSameDay ? baseStats.dailyXp + xpEarned : xpEarned
      const nextTotalXp = baseStats.totalXp + xpEarned
      const streakFromLogs = computeStreakFromReviewLogs(allLogs, now)

      const wordsLearned = allCards.filter((c) => c.reps > 0).length
      const wordsMastered = allCards.filter((c) => c.bucket === 'mastered').length

      const nextStats: UserStats = {
        ...baseStats,
        streakDays: Math.max(1, streakFromLogs),
        dailyXp: nextDailyXp,
        totalXp: nextTotalXp,
        wordsLearned,
        wordsMastered,
        lastActiveDate: todayKey,
        heatmap: mergeHeatmapWithXp(baseStats.heatmap, todayKey, xpEarned, now),
      }

      await db.userStats.put(nextStats)

      return {
        card: nextCard,
        log,
        xpEarned,
        userStats: nextStats,
      }
    },
  )
}

export interface ExerciseResultInput {
  correct: boolean
  hintsUsed: boolean
}

export interface RecordExerciseOutput {
  card: FSRSCardRecord
  lapsed: boolean
}

export async function recordExerciseResult(
  lexemeId: string,
  result: ExerciseResultInput,
  now: Date = new Date(),
): Promise<RecordExerciseOutput> {
  const scheduler = await getFsrsScheduler()
  const nowIso = now.toISOString()

  return db.transaction(
    'rw',
    db.fsrsCards,
    db.reviewLogs,
    db.mistakeLogs,
    db.userStats,
    async () => {
      const existing = await db.fsrsCards.where('lexemeId').equals(lexemeId).first()
      const currentCard =
        existing ?? createNewFsrsCardSync(scheduler, lexemeId, now)
      const isUnseen =
        !existing || currentCard.state === State.New || currentCard.reps === 0

      let finalCard = currentCard
      let lapsed = false

      if (!result.correct) {
        const nextWeakScore = (currentCard.weakScore ?? 0) + 1
        const rated = rateCardWithScheduler(scheduler, currentCard, 'again', now, {
          weakScore: nextWeakScore,
          lastErrorAt: nowIso,
        })
        finalCard = rated.card
        lapsed = true
        await db.fsrsCards.put(finalCard)
        await db.reviewLogs.add(rated.log)
        await db.mistakeLogs.add({
          lexemeId,
          source: 'lesson',
          hintsUsed: result.hintsUsed,
          createdAt: nowIso,
        })
      } else if (isUnseen) {
        const rating: FsrsRatingKey = result.hintsUsed ? 'hard' : 'good'
        const rated = rateCardWithScheduler(scheduler, currentCard, rating, now, {
          weakScore: 0,
        })
        finalCard = rated.card
        await db.fsrsCards.put(finalCard)
        await db.reviewLogs.add(rated.log)
      } else if (!result.hintsUsed && isCardDue(currentCard, now)) {
        const nextWeakScore = Math.max(0, (currentCard.weakScore ?? 0) - 1)
        const rated = rateCardWithScheduler(scheduler, currentCard, 'good', now, {
          weakScore: nextWeakScore,
          lastErrorAt: currentCard.lastErrorAt,
        })
        finalCard = rated.card
        await db.fsrsCards.put(finalCard)
        await db.reviewLogs.add(rated.log)
      } else if (!result.hintsUsed && (currentCard.weakScore ?? 0) > 0) {
        const nextWeakScore = Math.max(0, (currentCard.weakScore ?? 0) - 1)
        const nextBucket = computeMasteryBucket(
          currentCard.state,
          currentCard.reps,
          currentCard.lapses,
          currentCard.stability,
          nextWeakScore,
        )
        const updatedDraft: FSRSCardRecord = {
          ...currentCard,
          weakScore: nextWeakScore,
          bucket: nextBucket,
        }
        const strength = getMemoryStrengthWithScheduler(scheduler, updatedDraft, now)
        finalCard = {
          ...updatedDraft,
          bucket: strength.bucket,
          strengthPercent: strength.retrievabilityPercent,
        }
        await db.fsrsCards.put(finalCard)
      }

      const [allCards, currentStats] = await Promise.all([
        db.fsrsCards.toArray(),
        db.userStats.get('local-user'),
      ])
      if (currentStats) {
        await db.userStats.put({
          ...currentStats,
          wordsLearned: allCards.filter((c) => c.reps > 0).length,
          wordsMastered: allCards.filter((c) => c.bucket === 'mastered').length,
        })
      }

      return { card: finalCard, lapsed }
    },
  )
}

export interface QueuedFlashcardItem {
  lexeme: Lexeme
  card: FSRSCardRecord
}

export async function getDueQueue(
  limit?: number,
  now: Date = new Date(),
): Promise<QueuedFlashcardItem[]> {
  const [cards, lexemes] = await Promise.all([
    db.fsrsCards.toArray(),
    db.lexemes.toArray(),
  ])
  const lexemeMap = new Map(lexemes.map((lex) => [lex.id, lex]))

  const dueItems: QueuedFlashcardItem[] = []
  for (const card of cards) {
    if (!isCardDue(card, now)) continue
    const lexeme = lexemeMap.get(card.lexemeId)
    if (!lexeme) continue
    dueItems.push({ lexeme, card })
  }

  dueItems.sort((a, b) => {
    const aWeak =
      a.card.bucket === 'weak' ||
      a.card.state === State.Relearning ||
      (a.card.weakScore ?? 0) > 0
        ? 0
        : 1
    const bWeak =
      b.card.bucket === 'weak' ||
      b.card.state === State.Relearning ||
      (b.card.weakScore ?? 0) > 0
        ? 0
        : 1
    if (aWeak !== bWeak) return aWeak - bWeak
    return new Date(a.card.due).getTime() - new Date(b.card.due).getTime()
  })

  return typeof limit === 'number' ? dueItems.slice(0, limit) : dueItems
}

export async function getWeakWords(limit?: number): Promise<QueuedFlashcardItem[]> {
  const [cards, lexemes] = await Promise.all([
    db.fsrsCards.toArray(),
    db.lexemes.toArray(),
  ])
  const lexemeMap = new Map(lexemes.map((lex) => [lex.id, lex]))

  const weakItems: QueuedFlashcardItem[] = []
  for (const card of cards) {
    const isWeak =
      card.bucket === 'weak' ||
      (card.weakScore ?? 0) > 0 ||
      card.lapses > 0 ||
      card.state === State.Relearning
    if (!isWeak) continue
    const lexeme = lexemeMap.get(card.lexemeId)
    if (!lexeme) continue
    weakItems.push({ lexeme, card })
  }

  weakItems.sort((a, b) => {
    const scoreDiff = (b.card.weakScore ?? 0) - (a.card.weakScore ?? 0)
    if (scoreDiff !== 0) return scoreDiff
    const lapseDiff = b.card.lapses - a.card.lapses
    if (lapseDiff !== 0) return lapseDiff
    return a.card.strengthPercent - b.card.strengthPercent
  })

  return typeof limit === 'number' ? weakItems.slice(0, limit) : weakItems
}

export async function getPracticeAheadQueue(
  limit: number = 10,
  now: Date = new Date(),
): Promise<QueuedFlashcardItem[]> {
  const scheduler = await getFsrsScheduler()
  const [cards, lexemes] = await Promise.all([
    db.fsrsCards.toArray(),
    db.lexemes.orderBy('frequencyRank').toArray(),
  ])

  const cardByLexeme = new Map(cards.map((c) => [c.lexemeId, c]))
  const queue: QueuedFlashcardItem[] = []

  // First include any unseen/new lexemes sorted by frequency rank
  for (const lexeme of lexemes) {
    if (queue.length >= limit) break
    const existing = cardByLexeme.get(lexeme.id)
    if (!existing) {
      queue.push({
        lexeme,
        card: createNewFsrsCardSync(scheduler, lexeme.id, now),
      })
    } else if (existing.state === State.New || existing.reps === 0) {
      queue.push({ lexeme, card: existing })
    }
  }

  // If still below limit, fill with earliest upcoming scheduled cards
  if (queue.length < limit) {
    const queuedIds = new Set(queue.map((q) => q.lexeme.id))
    const lexemeMap = new Map(lexemes.map((l) => [l.id, l]))
    const sortedCards = [...cards].sort(
      (a, b) => new Date(a.due).getTime() - new Date(b.due).getTime(),
    )
    for (const card of sortedCards) {
      if (queue.length >= limit) break
      if (queuedIds.has(card.lexemeId)) continue
      const lexeme = lexemeMap.get(card.lexemeId)
      if (!lexeme) continue
      queue.push({ lexeme, card })
    }
  }

  return queue
}
