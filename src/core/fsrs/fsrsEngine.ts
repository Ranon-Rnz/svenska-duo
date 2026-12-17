import {
  DefaultScheduler,
  Rating,
  State,
  type DefaultScheduler as DefaultSchedulerInstance,
  type DefaultSchedulerCard,
  type Grade,
} from 'ts-fsrs'
import type {
  FSRSCardRecord,
  FsrsRatingKey,
  ReviewLogRecord,
  WordMasteryBucket,
} from '../types/domain'

const RATING_MAP: Record<FsrsRatingKey, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
}

export const FSRS_RATINGS: readonly FsrsRatingKey[] = [
  'again',
  'hard',
  'good',
  'easy',
]

let schedulerPromise: Promise<DefaultSchedulerInstance<'FSRS-7'>> | null = null

export function getFsrsScheduler(): Promise<DefaultSchedulerInstance<'FSRS-7'>> {
  if (!schedulerPromise) {
    schedulerPromise = DefaultScheduler({
      version: 'FSRS-7',
      enableFuzz: true,
    })
  }
  return schedulerPromise
}

export function computeMasteryBucket(
  state: 0 | 1 | 2 | 3,
  reps: number,
  lapses: number,
  stability: number,
): WordMasteryBucket {
  if (state === State.New || reps === 0) return 'new'
  if (state === State.Relearning || lapses >= 2 || stability < 2) return 'weak'
  if (state === State.Review && stability >= 14 && lapses === 0) return 'mastered'
  return 'learning'
}

export function computeStrengthPercent(
  state: 0 | 1 | 2 | 3,
  reps: number,
  lapses: number,
  stability: number,
): number {
  if (state === State.New || reps === 0) return 0
  const base = Math.min(100, Math.round((Math.log1p(stability) / Math.log1p(30)) * 100))
  const penalty = Math.min(35, lapses * 12)
  return Math.max(10, base - penalty)
}

function toSchedulerCard(
  scheduler: DefaultSchedulerInstance<'FSRS-7'>,
  record: FSRSCardRecord,
): DefaultSchedulerCard<'FSRS-7'> {
  const base = scheduler.newCard({ now: new Date(record.due) })
  return {
    ...base,
    cardId: record.id,
    dueAt: new Date(record.due),
    lastReviewAt: record.lastReview ? new Date(record.lastReview) : null,
    stability: record.stability,
    difficulty: record.difficulty,
    scheduledDays: record.scheduledDays,
    reps: record.reps,
    lapses: record.lapses,
    state: record.state,
  }
}

function toCardRecord(
  lexemeId: string,
  cardId: string,
  card: DefaultSchedulerCard<'FSRS-7'>,
): FSRSCardRecord {
  const state = card.state as 0 | 1 | 2 | 3
  return {
    id: cardId,
    lexemeId,
    due: card.dueAt.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: 0,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    state,
    lastReview: card.lastReviewAt ? card.lastReviewAt.toISOString() : undefined,
    bucket: computeMasteryBucket(state, card.reps, card.lapses, card.stability),
    strengthPercent: computeStrengthPercent(
      state,
      card.reps,
      card.lapses,
      card.stability,
    ),
  }
}

export async function createNewFsrsCard(
  lexemeId: string,
  now: Date = new Date(),
): Promise<FSRSCardRecord> {
  const scheduler = await getFsrsScheduler()
  const card = scheduler.newCard({ now })
  return toCardRecord(lexemeId, `card-${lexemeId}`, card)
}

export interface RatingPreview {
  rating: FsrsRatingKey
  scheduledDays: number
  nextDue: string
}

export async function previewRatings(
  record: FSRSCardRecord,
  now: Date = new Date(),
): Promise<RatingPreview[]> {
  const scheduler = await getFsrsScheduler()
  const card = toSchedulerCard(scheduler, record)
  const previews = scheduler.preview({ card, now })

  const byGrade = new Map<Grade, DefaultSchedulerCard<'FSRS-7'>>()
  for (const item of previews) {
    byGrade.set(item.grade, item.card)
  }

  return FSRS_RATINGS.map((ratingKey) => {
    const grade = RATING_MAP[ratingKey]
    const nextCard = byGrade.get(grade) ?? card
    return {
      rating: ratingKey,
      scheduledDays: nextCard.scheduledDays,
      nextDue: nextCard.dueAt.toISOString(),
    }
  })
}

export interface RatedCardResult {
  card: FSRSCardRecord
  log: ReviewLogRecord
}

export async function rateCard(
  record: FSRSCardRecord,
  rating: FsrsRatingKey,
  now: Date = new Date(),
): Promise<RatedCardResult> {
  const scheduler = await getFsrsScheduler()
  const card = toSchedulerCard(scheduler, record)
  const grade = RATING_MAP[rating]
  const result = scheduler.review({ card, grade, now })

  return {
    card: toCardRecord(record.lexemeId, record.id, result.card),
    log: {
      cardId: record.id,
      lexemeId: record.lexemeId,
      rating: grade as 1 | 2 | 3 | 4,
      state: result.revlog.state as 0 | 1 | 2 | 3,
      due: result.card.dueAt.toISOString(),
      stability: result.card.stability,
      difficulty: result.card.difficulty,
      reviewedAt: now.toISOString(),
    },
  }
}

export function isCardDue(record: FSRSCardRecord, now: Date = new Date()): boolean {
  return new Date(record.due).getTime() <= now.getTime()
}
