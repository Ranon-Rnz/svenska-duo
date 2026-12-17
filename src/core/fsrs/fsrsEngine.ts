import {
  DefaultScheduler,
  Rating,
  State,
  type DefaultScheduler as DefaultSchedulerInstance,
  type DefaultSchedulerCard,
  type Grade,
} from 'ts-fsrs'
import type {
  ForecastDay,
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
  weakScore: number = 0,
): WordMasteryBucket {
  if (state === State.New || reps === 0) return 'new'
  if (
    state === State.Relearning ||
    lapses >= 2 ||
    weakScore >= 2 ||
    stability < 2
  ) {
    return 'weak'
  }
  if (
    state === State.Review &&
    stability >= 14 &&
    lapses === 0 &&
    weakScore === 0
  ) {
    return 'mastered'
  }
  return 'learning'
}

export function computeStrengthPercent(
  state: 0 | 1 | 2 | 3,
  reps: number,
  lapses: number,
  stability: number,
  weakScore: number = 0,
): number {
  if (state === State.New || reps === 0) return 0
  const base = Math.min(
    100,
    Math.round((Math.log1p(Math.max(0, stability)) / Math.log1p(30)) * 100),
  )
  const penalty = Math.min(40, lapses * 10 + weakScore * 6)
  return Math.max(10, base - penalty)
}

export function formatIntervalLabel(
  dueAt: string | Date,
  now: Date = new Date(),
  scheduledDays?: number,
): string {
  const dueDate = dueAt instanceof Date ? dueAt : new Date(dueAt)
  const diffMs = Math.max(0, dueDate.getTime() - now.getTime())
  const effectiveDays =
    typeof scheduledDays === 'number' && Number.isFinite(scheduledDays)
      ? scheduledDays
      : diffMs / 86_400_000

  if (effectiveDays >= 365) {
    const years = Math.round((effectiveDays / 365) * 10) / 10
    return `${years}y`
  }
  if (effectiveDays >= 30) {
    const months = Math.max(1, Math.round(effectiveDays / 30))
    return `${months}mo`
  }
  if (effectiveDays >= 1 || diffMs >= 23.5 * 3_600_000) {
    const days = Math.max(1, Math.round(effectiveDays || diffMs / 86_400_000))
    return `${days}d`
  }
  const diffMinutes = Math.max(1, Math.round(diffMs / 60_000))
  if (diffMinutes >= 60) {
    const hours = Math.max(1, Math.round(diffMs / 3_600_000))
    return `${hours}h`
  }
  return `${diffMinutes}m`
}

export function toSchedulerCard(
  scheduler: DefaultSchedulerInstance<'FSRS-7'>,
  record: FSRSCardRecord,
): DefaultSchedulerCard<'FSRS-7'> {
  const base = scheduler.newCard({ now: new Date(record.due) })
  const stability = Math.max(0, record.stability)
  const stabilityFast =
    typeof record.stabilityFast === 'number' && record.stabilityFast > 0
      ? record.stabilityFast
      : stability
  return {
    ...base,
    cardId: record.id,
    dueAt: new Date(record.due),
    lastReviewAt: record.lastReview ? new Date(record.lastReview) : null,
    stability,
    stabilityFast,
    difficulty: record.difficulty,
    scheduledDays: record.scheduledDays,
    reps: record.reps,
    lapses: record.lapses,
    learningStep: record.learningStep ?? 0,
    state: record.state,
    scheduleStatus:
      record.state === State.New
        ? 'new'
        : record.state === State.Review
          ? 'review'
          : 'learning',
  }
}

export function toCardRecord(
  lexemeId: string,
  cardId: string,
  card: DefaultSchedulerCard<'FSRS-7'>,
  options?: {
    elapsedDays?: number
    weakScore?: number
    lastErrorAt?: string
    retrievabilityPercent?: number
  },
): FSRSCardRecord {
  const state = card.state as 0 | 1 | 2 | 3
  const weakScore = Math.max(0, options?.weakScore ?? 0)
  const bucket = computeMasteryBucket(
    state,
    card.reps,
    card.lapses,
    card.stability,
    weakScore,
  )
  const strengthPercent =
    typeof options?.retrievabilityPercent === 'number'
      ? options.retrievabilityPercent
      : computeStrengthPercent(
          state,
          card.reps,
          card.lapses,
          card.stability,
          weakScore,
        )

  return {
    id: cardId,
    lexemeId,
    due: card.dueAt.toISOString(),
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    elapsedDays: options?.elapsedDays ?? 0,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    learningStep: card.learningStep,
    state,
    lastReview: card.lastReviewAt ? card.lastReviewAt.toISOString() : undefined,
    bucket,
    strengthPercent,
    weakScore,
    lastErrorAt: options?.lastErrorAt,
  }
}

export function createNewFsrsCardSync(
  scheduler: DefaultSchedulerInstance<'FSRS-7'>,
  lexemeId: string,
  now: Date = new Date(),
): FSRSCardRecord {
  const card = scheduler.newCard({ now })
  return toCardRecord(lexemeId, `card-${lexemeId}`, card)
}

export async function createNewFsrsCard(
  lexemeId: string,
  now: Date = new Date(),
): Promise<FSRSCardRecord> {
  const scheduler = await getFsrsScheduler()
  return createNewFsrsCardSync(scheduler, lexemeId, now)
}

export interface MemoryStrengthInfo {
  retrievabilityPercent: number
  bucket: WordMasteryBucket
}

export function getMemoryStrengthWithScheduler(
  scheduler: DefaultSchedulerInstance<'FSRS-7'>,
  record: FSRSCardRecord,
  now: Date = new Date(),
): MemoryStrengthInfo {
  const weakScore = record.weakScore ?? 0
  const bucket = computeMasteryBucket(
    record.state,
    record.reps,
    record.lapses,
    record.stability,
    weakScore,
  )
  if (record.state === State.New || record.reps === 0 || record.stability <= 0) {
    return { retrievabilityPercent: 0, bucket }
  }
  const elapsedDays = record.lastReview
    ? Math.max(0, scheduler.chrono.difference(new Date(record.lastReview), now))
    : 0
  const retrievability = scheduler.model.forgettingCurve(
    {
      stability: Math.max(0.0001, record.stability),
      stabilityFast: Math.max(
        0.0001,
        record.stabilityFast > 0 ? record.stabilityFast : record.stability,
      ),
      difficulty: Math.min(10, Math.max(1, record.difficulty || 5)),
    },
    elapsedDays,
  )
  const rawPercent = Math.round(retrievability * 100)
  const penalty = Math.min(25, weakScore * 6)
  return {
    retrievabilityPercent: Math.max(5, Math.min(100, rawPercent - penalty)),
    bucket,
  }
}

export function getMemoryStrengthSync(
  record: FSRSCardRecord,
): MemoryStrengthInfo {
  const weakScore = record.weakScore ?? 0
  return {
    retrievabilityPercent: computeStrengthPercent(
      record.state,
      record.reps,
      record.lapses,
      record.stability,
      weakScore,
    ),
    bucket: computeMasteryBucket(
      record.state,
      record.reps,
      record.lapses,
      record.stability,
      weakScore,
    ),
  }
}

export async function getMemoryStrength(
  record: FSRSCardRecord,
  now: Date = new Date(),
): Promise<MemoryStrengthInfo> {
  const scheduler = await getFsrsScheduler()
  return getMemoryStrengthWithScheduler(scheduler, record, now)
}

export interface RatingPreview {
  rating: FsrsRatingKey
  label: string
  scheduledDays: number
  nextDue: string
}

export function previewRatingsWithScheduler(
  scheduler: DefaultSchedulerInstance<'FSRS-7'>,
  record: FSRSCardRecord,
  now: Date = new Date(),
): RatingPreview[] {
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
      label: formatIntervalLabel(nextCard.dueAt, now, nextCard.scheduledDays),
      scheduledDays: nextCard.scheduledDays,
      nextDue: nextCard.dueAt.toISOString(),
    }
  })
}

export async function previewRatings(
  record: FSRSCardRecord,
  now: Date = new Date(),
): Promise<RatingPreview[]> {
  const scheduler = await getFsrsScheduler()
  return previewRatingsWithScheduler(scheduler, record, now)
}

export interface RatedCardResult {
  card: FSRSCardRecord
  log: ReviewLogRecord
}

export function rateCardWithScheduler(
  scheduler: DefaultSchedulerInstance<'FSRS-7'>,
  record: FSRSCardRecord,
  rating: FsrsRatingKey,
  now: Date = new Date(),
  options?: {
    weakScore?: number
    lastErrorAt?: string
  },
): RatedCardResult {
  const card = toSchedulerCard(scheduler, record)
  const grade = RATING_MAP[rating]
  const elapsedDays = record.lastReview
    ? Math.max(0, scheduler.chrono.difference(new Date(record.lastReview), now))
    : 0
  const result = scheduler.review({ card, grade, now })
  const weakScore = options?.weakScore ?? record.weakScore ?? 0
  const lastErrorAt = options?.lastErrorAt ?? record.lastErrorAt

  const provisional = toCardRecord(record.lexemeId, record.id, result.card, {
    elapsedDays,
    weakScore,
    lastErrorAt,
  })
  const strength = getMemoryStrengthWithScheduler(scheduler, provisional, now)

  return {
    card: {
      ...provisional,
      bucket: strength.bucket,
      strengthPercent: strength.retrievabilityPercent,
    },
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

export async function rateCard(
  record: FSRSCardRecord,
  rating: FsrsRatingKey,
  now: Date = new Date(),
): Promise<RatedCardResult> {
  const scheduler = await getFsrsScheduler()
  return rateCardWithScheduler(scheduler, record, rating, now)
}

export function isCardDue(
  record: FSRSCardRecord,
  now: Date = new Date(),
): boolean {
  return new Date(record.due).getTime() <= now.getTime()
}

function toLocalDateKeyEngine(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Computes a 7-day FSRS review forecast starting from today (`offsetDays = 0..6`).
 * Today includes all cards currently due (including overdue) or due before midnight tonight.
 */
export function buildSevenDayForecast(
  cards: readonly Pick<FSRSCardRecord, 'due' | 'state' | 'reps'>[],
  now: Date = new Date(),
): ForecastDay[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days: ForecastDay[] = []
  for (let offset = 0; offset < 7; offset += 1) {
    const dayDate = new Date(
      startOfToday.getFullYear(),
      startOfToday.getMonth(),
      startOfToday.getDate() + offset,
    )
    days.push({
      dateKey: toLocalDateKeyEngine(dayDate),
      offsetDays: offset,
      dueCount: 0,
    })
  }

  const endOfTodayMs = new Date(
    startOfToday.getFullYear(),
    startOfToday.getMonth(),
    startOfToday.getDate(),
    23,
    59,
    59,
    999,
  ).getTime()

  for (const card of cards) {
    if (card.state === State.New || card.reps === 0) continue
    const dueMs = new Date(card.due).getTime()
    if (Number.isNaN(dueMs)) continue

    if (dueMs <= endOfTodayMs) {
      days[0].dueCount += 1
      continue
    }

    const dueDate = new Date(dueMs)
    const dueMidnight = new Date(
      dueDate.getFullYear(),
      dueDate.getMonth(),
      dueDate.getDate(),
    )
    const diffDays = Math.round(
      (dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000,
    )
    if (diffDays >= 1 && diffDays < 7) {
      days[diffDays].dueCount += 1
    }
  }

  return days
}
