import { db } from '../../data/db'
import type { DailyQuestActivity } from '../types/domain'
import { getDailyQuestMetaKey, parseDailyQuestActivity } from './questsEngine'

export async function recordDailyQuestIncrementInTx(
  dateKey: string,
  delta: Partial<Omit<DailyQuestActivity, 'dateKey'>>,
  nowIso: string,
): Promise<DailyQuestActivity> {
  const key = getDailyQuestMetaKey(dateKey)
  const existing = await db.metadata.get(key)
  const base = parseDailyQuestActivity(existing?.value, dateKey)
  const next: DailyQuestActivity = {
    dateKey,
    lessonStepsToday: base.lessonStepsToday + (delta.lessonStepsToday ?? 0),
    flashcardsToday: base.flashcardsToday + (delta.flashcardsToday ?? 0),
    minimalPairsRoundsToday:
      base.minimalPairsRoundsToday + (delta.minimalPairsRoundsToday ?? 0),
    reviewItemsToday: base.reviewItemsToday + (delta.reviewItemsToday ?? 0),
  }
  await db.metadata.put({
    key,
    value: JSON.stringify(next),
    updatedAt: nowIso,
  })
  return next
}
