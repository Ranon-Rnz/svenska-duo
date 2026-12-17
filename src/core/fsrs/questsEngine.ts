import type { DailyQuestActivity } from '../types/domain'

export const DAILY_QUEST_XP_KEY_PREFIX = 'dailyQuests:'

export function getDailyQuestMetaKey(dateKey: string): string {
  return `${DAILY_QUEST_XP_KEY_PREFIX}${dateKey}`
}

export function createEmptyDailyQuestActivity(
  dateKey: string,
): DailyQuestActivity {
  return {
    dateKey,
    lessonStepsToday: 0,
    flashcardsToday: 0,
    minimalPairsRoundsToday: 0,
    reviewItemsToday: 0,
  }
}

export function parseDailyQuestActivity(
  rawValue: string | undefined,
  dateKey: string,
): DailyQuestActivity {
  if (!rawValue) return createEmptyDailyQuestActivity(dateKey)
  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyDailyQuestActivity(dateKey)
    }
    const obj = parsed as Record<string, unknown>
    if (obj.dateKey !== dateKey) {
      return createEmptyDailyQuestActivity(dateKey)
    }
    const num = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0
    return {
      dateKey,
      lessonStepsToday: num(obj.lessonStepsToday),
      flashcardsToday: num(obj.flashcardsToday),
      minimalPairsRoundsToday: num(obj.minimalPairsRoundsToday),
      reviewItemsToday: num(obj.reviewItemsToday),
    }
  } catch {
    return createEmptyDailyQuestActivity(dateKey)
  }
}

export interface EvaluatedDailyQuest {
  id: 'xp_goal' | 'lesson_or_cards' | 'pairs_or_review'
  completed: boolean
  current: number
  target: number
  mode?: 'xp' | 'lesson' | 'cards' | 'pairs' | 'review'
}

export function evaluateDailyQuests(
  activity: DailyQuestActivity,
  dailyXp: number,
  dailyGoalXp: number,
): EvaluatedDailyQuest[] {
  const safeGoal = Math.max(1, dailyGoalXp)
  const q1Done = dailyXp >= safeGoal

  const lessonDone = activity.lessonStepsToday >= 1
  const q2Done = lessonDone || activity.flashcardsToday >= 10

  const pairsDone = activity.minimalPairsRoundsToday >= 1
  const q3Done = pairsDone || activity.reviewItemsToday >= 5

  return [
    {
      id: 'xp_goal',
      completed: q1Done,
      current: Math.min(dailyXp, safeGoal),
      target: safeGoal,
      mode: 'xp',
    },
    {
      id: 'lesson_or_cards',
      completed: q2Done,
      current: lessonDone ? 1 : Math.min(activity.flashcardsToday, 10),
      target: lessonDone ? 1 : 10,
      mode: lessonDone ? 'lesson' : 'cards',
    },
    {
      id: 'pairs_or_review',
      completed: q3Done,
      current: pairsDone ? 1 : Math.min(activity.reviewItemsToday, 5),
      target: pairsDone ? 1 : 5,
      mode: pairsDone ? 'pairs' : 'review',
    },
  ]
}
