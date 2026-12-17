import type { FSRSCardRecord, LessonProgress, Lexeme, ReviewLogRecord, UserStats } from '../../core/types/domain'

export interface SyncSnapshot {
  version: number
  exportedAt: string
  lexemes: Lexeme[]
  fsrsCards: FSRSCardRecord[]
  reviewLogs: ReviewLogRecord[]
  lessonProgress: LessonProgress[]
  userStats: UserStats | null
}

export interface SyncAdapter {
  readonly kind: 'local' | 'supabase'
  exportSnapshot(): Promise<SyncSnapshot>
  importSnapshot(snapshot: SyncSnapshot): Promise<void>
  pushToRemote?(): Promise<void>
  pullFromRemote?(): Promise<SyncSnapshot | null>
}

export class LocalOnlySyncAdapter implements SyncAdapter {
  readonly kind = 'local' as const

  async exportSnapshot(): Promise<SyncSnapshot> {
    // Phase 1 wires full Dexie table serialization.
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      lexemes: [],
      fsrsCards: [],
      reviewLogs: [],
      lessonProgress: [],
      userStats: null,
    }
  }

  async importSnapshot(_snapshot: SyncSnapshot): Promise<void> {
    // Phase 1 wires transactional Dexie restore.
  }
}

export const syncAdapter: SyncAdapter = new LocalOnlySyncAdapter()
