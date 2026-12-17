import { Dexie, type EntityTable } from 'dexie'
import type {
  FSRSCardRecord,
  LessonProgress,
  Lexeme,
  ReviewLogRecord,
  UserStats,
} from '../core/types/domain'

const db = new Dexie('SvenskaDuoDB') as Dexie & {
  lexemes: EntityTable<Lexeme, 'id'>
  fsrsCards: EntityTable<FSRSCardRecord, 'id'>
  reviewLogs: EntityTable<ReviewLogRecord, 'id'>
  lessonProgress: EntityTable<LessonProgress, 'nodeId'>
  userStats: EntityTable<UserStats, 'id'>
}

db.version(1).stores({
  lexemes: 'id, unitId, cefr, partOfSpeech, gender',
  fsrsCards: 'id, lexemeId, due, state, bucket',
  reviewLogs: '++id, cardId, lexemeId, reviewedAt',
  lessonProgress: 'nodeId, unitId, status',
  userStats: 'id',
})

export { db }
