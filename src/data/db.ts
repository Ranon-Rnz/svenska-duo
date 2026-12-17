import { Dexie, type EntityTable } from 'dexie'
import type {
  CourseUnit,
  FSRSCardRecord,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
  MetadataRecord,
  MinimalPair,
  MistakeLogRecord,
  ReviewLogRecord,
  UserStats,
} from '../core/types/domain'

const db = new Dexie('SvenskaDuoDB') as Dexie & {
  lexemes: EntityTable<Lexeme, 'id'>
  fsrsCards: EntityTable<FSRSCardRecord, 'id'>
  reviewLogs: EntityTable<ReviewLogRecord, 'id'>
  lessonProgress: EntityTable<LessonProgress, 'nodeId'>
  userStats: EntityTable<UserStats, 'id'>
  units: EntityTable<CourseUnit, 'id'>
  lessonNodes: EntityTable<LessonNodeSpec, 'id'>
  minimalPairs: EntityTable<MinimalPair, 'id'>
  mistakeLogs: EntityTable<MistakeLogRecord, 'id'>
  metadata: EntityTable<MetadataRecord, 'key'>
}

db.version(1).stores({
  lexemes: 'id, unitId, cefr, partOfSpeech, gender',
  fsrsCards: 'id, lexemeId, due, state, bucket',
  reviewLogs: '++id, cardId, lexemeId, reviewedAt',
  lessonProgress: 'nodeId, unitId, status',
  userStats: 'id',
})

db.version(2)
  .stores({
    lexemes: 'id, unitId, cefr, partOfSpeech, gender, frequencyRank',
    fsrsCards: 'id, lexemeId, due, state, bucket, weakScore',
    reviewLogs: '++id, cardId, lexemeId, reviewedAt',
    lessonProgress: 'nodeId, unitId, status',
    userStats: 'id',
    units: 'id, sectionId, cefr, order',
    lessonNodes: 'id, unitId, order',
    minimalPairs: 'id, unitId, contrastType',
    mistakeLogs: '++id, lexemeId, source, createdAt',
    metadata: 'key',
  })
  .upgrade((tx) => {
    return tx
      .table('fsrsCards')
      .toCollection()
      .modify((card: Record<string, unknown>) => {
        if (typeof card.stabilityFast !== 'number') {
          card.stabilityFast =
            typeof card.stability === 'number' ? card.stability : 0
        }
        if (typeof card.learningStep !== 'number') {
          card.learningStep = 0
        }
        if (typeof card.weakScore !== 'number') {
          card.weakScore = card.bucket === 'weak' ? 2 : 0
        }
      })
  })

export { db }
