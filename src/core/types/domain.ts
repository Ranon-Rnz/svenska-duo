export type CefrLevel = 'A0' | 'A1' | 'A2' | 'B1'

export type WordGender = 'en' | 'ett' | null

export type PartOfSpeech =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'pronoun'
  | 'preposition'
  | 'conjunction'
  | 'numeral'
  | 'question'
  | 'phrase'
  | 'interjection'
  | 'other'

export type WordMasteryBucket = 'new' | 'learning' | 'weak' | 'mastered'

export type FsrsRatingKey = 'again' | 'hard' | 'good' | 'easy'

export type ThemeMode = 'dark' | 'light'

export type AppLanguage = 'en' | 'ru'

export type UnitAccentColor = 'green' | 'blue' | 'purple' | 'gold'

export interface LexemeInflections {
  definite?: string | null
  plural?: string | null
  definitePlural?: string | null
  present?: string | null
  past?: string | null
  supine?: string | null
  imperative?: string | null
  neuter?: string | null
  pluralAdj?: string | null
}

export interface PhraseChunk {
  id: string
  sv: string
  en: string
  ru?: string
  audioFile: string
}

export interface Lexeme {
  id: string
  sv: string
  en: string
  ru?: string
  partOfSpeech: PartOfSpeech
  gender: WordGender
  cefr: CefrLevel
  inflections: LexemeInflections
  ipa: string
  frequencyRank: number
  unitId: string
  audioFile: string
  distractors: string[]
  chunks: PhraseChunk[]
}

export type SoundKey = 'sj' | 'tj' | 'j' | 'k-hard' | 'g-hard' | 'sk-hard'

/** A letter or sound taught in A0. Not a word: no FSRS card, not listed in Words. */
export interface SoundItem {
  id: string
  unitId: string
  kind: 'letter' | 'sound' | 'length'
  /** Letter name or carrier word, exactly as spoken in `audioFile`. */
  text: string
  audioFile: string
  en?: string
  ru?: string
  grapheme?: string
  soundKey?: SoundKey
  vowelLength?: 'long' | 'short'
  partnerId?: string
  confusables: string[]
}

export interface GuidebookTip {
  id: string
  title: string
  titleRu?: string
  summary: string
  summaryRu?: string
  ruleBullets: string[]
  ruleBulletsRu?: string[]
  examples: PhraseChunk[]
}

export type PathNodeKind = 'lesson' | 'review' | 'chest'

export type PracticeNodeType = 'en_ett' | 'v2' | 'flashcards'

export type PathNodeStatus = 'completed' | 'active' | 'locked'

export interface LessonNodeSpec {
  id: string
  unitId: string
  order: number
  title: string
  subtitle: string
  kind: PathNodeKind
  practiceType?: PracticeNodeType
  xpReward: number
  offsetX: number
  lexemeIds: string[]
  soundIds?: string[]
}

export interface LessonNode extends LessonNodeSpec {
  status: PathNodeStatus
  progressPercent: number
  stepsCompleted?: number
  totalSteps?: number
}

export interface CourseUnit {
  id: string
  sectionId: string
  order: number
  cefr: CefrLevel
  title: string
  subtitle: string
  theme: string
  accentColor: UnitAccentColor
  guidebook: GuidebookTip[]
  nodes: LessonNodeSpec[]
}

export interface CourseSection {
  id: string
  cefr: CefrLevel
  title: string
  description: string
  units: CourseUnit[]
}

export interface MinimalPair {
  id: string
  unitId: string
  contrastType: string
  tip: string
  tipRu?: string
  wordA: string
  ipaA: string
  enA: string
  ruA?: string
  audioA: string
  wordB: string
  ipaB: string
  enB: string
  ruB?: string
  audioB: string
}

export interface CurriculumBundle {
  version: number
  curriculumId: string
  sections: CourseSection[]
  lexemes: Lexeme[]
  minimalPairs: MinimalPair[]
  soundItems?: SoundItem[]
}

export interface FSRSCardRecord {
  id: string
  lexemeId: string
  due: string
  stability: number
  stabilityFast: number
  difficulty: number
  elapsedDays: number
  scheduledDays: number
  reps: number
  lapses: number
  learningStep: number
  state: 0 | 1 | 2 | 3
  lastReview?: string
  bucket: WordMasteryBucket
  strengthPercent: number
  weakScore: number
  lastErrorAt?: string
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

export interface MistakeLogRecord {
  id?: number
  lexemeId: string
  source: 'lesson' | 'flashcard' | 'weak_drill'
  hintsUsed: boolean
  createdAt: string
}

export interface LessonProgress {
  nodeId: string
  unitId: string
  status: PathNodeStatus
  completedCount: number
  totalSteps: number
  stepsCompleted?: number
  lastCompletedAt?: string
}

export interface DailyQuestActivity {
  dateKey: string
  lessonStepsToday: number
  flashcardsToday: number
  minimalPairsRoundsToday: number
  reviewItemsToday: number
}

export interface ForecastDay {
  dateKey: string
  offsetDays: number
  dueCount: number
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
  wordsMastered: number
  lastActiveDate: string
  heatmap: HeatmapDay[]
}

export interface MetadataRecord {
  key: string
  value: string
  updatedAt: string
}

export interface EnEttStats {
  totalRounds: number
  bestScore: number
  bestAccuracy: number
  totalCorrect: number
  totalAttempts: number
  lastPracticedAt: string
}

export interface V2Stats {
  totalRounds: number
  bestScore: number
  bestAccuracy: number
  totalCorrect: number
  totalAttempts: number
  lastPracticedAt: string
}

export interface SyncedPreferences {
  theme: ThemeMode
  language: AppLanguage
  hapticsEnabled: boolean
  sfxEnabled: boolean
  activeSectionId?: 'sec0' | 'sec1' | 'sec2'
  exploreMode: boolean
}
