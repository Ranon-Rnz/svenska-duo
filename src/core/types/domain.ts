export type CefrLevel = 'A1' | 'A2' | 'B1'

export type WordGender = 'en' | 'ett' | null

export type PartOfSpeech =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'phrase'
  | 'interjection'

export type WordMasteryBucket = 'new' | 'learning' | 'weak' | 'mastered'

export type FsrsRatingKey = 'again' | 'hard' | 'good' | 'easy'

export type ThemeMode = 'dark' | 'light'

export type AppLanguage = 'en' | 'ru'

export interface Lexeme {
  id: string
  swedish: string
  english: string
  gender: WordGender
  partOfSpeech: PartOfSpeech
  cefr: CefrLevel
  unitId: string
  phoneticHint?: string
  audioAsset?: string
  exampleSv?: string
  exampleEn?: string
}

export interface FSRSCardRecord {
  id: string
  lexemeId: string
  due: string
  stability: number
  difficulty: number
  elapsedDays: number
  scheduledDays: number
  reps: number
  lapses: number
  state: 0 | 1 | 2 | 3
  lastReview?: string
  bucket: WordMasteryBucket
  strengthPercent: number
}

export interface ReviewLogRecord {
  id?: number
  cardId: string
  lexemeId: string
  rating: 1 | 2 | 3 | 4
  state: 0 | 1 | 2 | 3
  due: string
  stability: number
  difficulty: number
  reviewedAt: string
}

export type PathNodeKind = 'lesson' | 'review' | 'chest'

export type PathNodeStatus = 'completed' | 'active' | 'locked'

export interface LessonNode {
  id: string
  unitId: string
  order: number
  title: string
  subtitle: string
  kind: PathNodeKind
  status: PathNodeStatus
  progressPercent: number
  xpReward: number
  offsetX: number
}

export interface LessonProgress {
  nodeId: string
  unitId: string
  status: PathNodeStatus
  completedCount: number
  totalSteps: number
  lastCompletedAt?: string
}

export interface HeatmapDay {
  date: string
  xp: number
  level: 0 | 1 | 2 | 3 | 4
}

export interface UserStats {
  id: string
  currentCefr: CefrLevel
  streakDays: number
  dailyXp: number
  dailyGoalXp: number
  totalXp: number
  wordsLearned: number
  lastActiveDate: string
  heatmap: HeatmapDay[]
}
