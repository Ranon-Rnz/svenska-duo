import type {
  FSRSCardRecord,
  HeatmapDay,
  LessonNode,
  LessonProgress,
  Lexeme,
  UserStats,
} from '../../core/types/domain'
import { db } from '../db'

export const SEED_LEXEMES: Lexeme[] = [
  {
    id: 'sv-hund',
    swedish: 'en hund',
    english: 'a dog',
    gender: 'en',
    partOfSpeech: 'noun',
    cefr: 'A1',
    unitId: 'sec1-unit1',
  },
  {
    id: 'sv-hus',
    swedish: 'ett hus',
    english: 'a house',
    gender: 'ett',
    partOfSpeech: 'noun',
    cefr: 'A1',
    unitId: 'sec1-unit1',
  },
  {
    id: 'sv-vatten',
    swedish: 'vatten',
    english: 'water',
    gender: 'ett',
    partOfSpeech: 'noun',
    cefr: 'A1',
    unitId: 'sec1-unit1',
  },
  {
    id: 'sv-tack',
    swedish: 'tack',
    english: 'thank you',
    gender: null,
    partOfSpeech: 'interjection',
    cefr: 'A1',
    unitId: 'sec1-unit1',
  },
  {
    id: 'sv-kaffe',
    swedish: 'kaffe',
    english: 'coffee',
    gender: 'ett',
    partOfSpeech: 'noun',
    cefr: 'A1',
    unitId: 'sec1-unit1',
  },
  {
    id: 'sv-ata',
    swedish: 'att äta',
    english: 'to eat',
    gender: null,
    partOfSpeech: 'verb',
    cefr: 'A1',
    unitId: 'sec1-unit1',
  },
]

const NOW_ISO = '2026-12-17T08:00:00.000Z'

export const SEED_CARDS: FSRSCardRecord[] = [
  {
    id: 'card-sv-hund',
    lexemeId: 'sv-hund',
    due: NOW_ISO,
    stability: 18.4,
    difficulty: 3.1,
    elapsedDays: 5,
    scheduledDays: 18,
    reps: 5,
    lapses: 0,
    state: 2,
    lastReview: '2026-12-10T08:00:00.000Z',
    bucket: 'mastered',
    strengthPercent: 88,
  },
  {
    id: 'card-sv-hus',
    lexemeId: 'sv-hus',
    due: NOW_ISO,
    stability: 5.2,
    difficulty: 4.8,
    elapsedDays: 2,
    scheduledDays: 5,
    reps: 3,
    lapses: 0,
    state: 2,
    lastReview: '2026-12-15T08:00:00.000Z',
    bucket: 'learning',
    strengthPercent: 54,
  },
  {
    id: 'card-sv-vatten',
    lexemeId: 'sv-vatten',
    due: NOW_ISO,
    stability: 1.4,
    difficulty: 6.7,
    elapsedDays: 1,
    scheduledDays: 1,
    reps: 4,
    lapses: 2,
    state: 3,
    lastReview: '2026-12-16T08:00:00.000Z',
    bucket: 'weak',
    strengthPercent: 24,
  },
  {
    id: 'card-sv-tack',
    lexemeId: 'sv-tack',
    due: NOW_ISO,
    stability: 24.0,
    difficulty: 2.3,
    elapsedDays: 7,
    scheduledDays: 24,
    reps: 6,
    lapses: 0,
    state: 2,
    lastReview: '2026-12-09T08:00:00.000Z',
    bucket: 'mastered',
    strengthPercent: 94,
  },
  {
    id: 'card-sv-kaffe',
    lexemeId: 'sv-kaffe',
    due: NOW_ISO,
    stability: 3.8,
    difficulty: 4.2,
    elapsedDays: 1,
    scheduledDays: 4,
    reps: 2,
    lapses: 0,
    state: 2,
    lastReview: '2026-12-15T08:00:00.000Z',
    bucket: 'learning',
    strengthPercent: 46,
  },
  {
    id: 'card-sv-ata',
    lexemeId: 'sv-ata',
    due: NOW_ISO,
    stability: 1.1,
    difficulty: 7.1,
    elapsedDays: 1,
    scheduledDays: 1,
    reps: 3,
    lapses: 2,
    state: 3,
    lastReview: '2026-12-16T08:00:00.000Z',
    bucket: 'weak',
    strengthPercent: 18,
  },
]

export const UNIT_1_PATH_NODES: LessonNode[] = [
  {
    id: 'node-1',
    unitId: 'sec1-unit1',
    order: 1,
    title: 'learn.nodes.n1Title',
    subtitle: 'learn.nodes.n1Sub',
    kind: 'lesson',
    status: 'completed',
    progressPercent: 100,
    xpReward: 15,
    offsetX: 0,
  },
  {
    id: 'node-2',
    unitId: 'sec1-unit1',
    order: 2,
    title: 'learn.nodes.n2Title',
    subtitle: 'learn.nodes.n2Sub',
    kind: 'lesson',
    status: 'completed',
    progressPercent: 100,
    xpReward: 15,
    offsetX: -46,
  },
  {
    id: 'node-3',
    unitId: 'sec1-unit1',
    order: 3,
    title: 'learn.nodes.n3Title',
    subtitle: 'learn.nodes.n3Sub',
    kind: 'lesson',
    status: 'active',
    progressPercent: 35,
    xpReward: 20,
    offsetX: -54,
  },
  {
    id: 'node-4',
    unitId: 'sec1-unit1',
    order: 4,
    title: 'learn.nodes.n4Title',
    subtitle: 'learn.nodes.n4Sub',
    kind: 'lesson',
    status: 'locked',
    progressPercent: 0,
    xpReward: 20,
    offsetX: 16,
  },
  {
    id: 'node-5',
    unitId: 'sec1-unit1',
    order: 5,
    title: 'learn.nodes.n5Title',
    subtitle: 'learn.nodes.n5Sub',
    kind: 'review',
    status: 'locked',
    progressPercent: 0,
    xpReward: 25,
    offsetX: 48,
  },
  {
    id: 'node-6',
    unitId: 'sec1-unit1',
    order: 6,
    title: 'learn.nodes.n6Title',
    subtitle: 'learn.nodes.n6Sub',
    kind: 'chest',
    status: 'locked',
    progressPercent: 0,
    xpReward: 50,
    offsetX: 0,
  },
]

export const SEED_LESSON_PROGRESS: LessonProgress[] = UNIT_1_PATH_NODES.map(
  (node) => ({
    nodeId: node.id,
    unitId: node.unitId,
    status: node.status,
    completedCount: node.status === 'completed' ? 4 : node.status === 'active' ? 1 : 0,
    totalSteps: 4,
    lastCompletedAt: node.status === 'completed' ? NOW_ISO : undefined,
  }),
)

function buildStubHeatmap(): HeatmapDay[] {
  const levels: (0 | 1 | 2 | 3 | 4)[] = [
    0, 1, 2, 0, 3, 2, 1,
    1, 2, 3, 2, 0, 1, 2,
    0, 0, 2, 3, 4, 2, 1,
    2, 1, 3, 4, 2, 1, 0,
    1, 2, 2, 3, 3, 4, 2,
    0, 1, 3, 2, 4, 3, 2,
    2, 3, 4, 2, 3, 4, 1,
  ]
  const baseDate = new Date('2026-10-30T00:00:00.000Z')
  return levels.map((level, idx) => {
    const d = new Date(baseDate)
    d.setUTCDate(baseDate.getUTCDate() + idx)
    return {
      date: d.toISOString().slice(0, 10),
      xp: level * 15,
      level,
    }
  })
}

export const SEED_USER_STATS: UserStats = {
  id: 'local-user',
  currentCefr: 'A1',
  streakDays: 4,
  dailyXp: 0,
  dailyGoalXp: 50,
  totalXp: 340,
  wordsLearned: 6,
  lastActiveDate: '2026-12-17',
  heatmap: buildStubHeatmap(),
}

// Phase 0 Review stub shows 12 due cards until full Phase 1 curriculum lands.
export const PHASE_0_DUE_STUB_COUNT = 12

export async function ensureSeedData(): Promise<void> {
  const existingCount = await db.lexemes.count()
  if (existingCount > 0) return

  await db.transaction(
    'rw',
    db.lexemes,
    db.fsrsCards,
    db.lessonProgress,
    db.userStats,
    async () => {
      await db.lexemes.bulkPut(SEED_LEXEMES)
      await db.fsrsCards.bulkPut(SEED_CARDS)
      await db.lessonProgress.bulkPut(SEED_LESSON_PROGRESS)
      await db.userStats.put(SEED_USER_STATS)
    },
  )
}
