import type { Lexeme } from '../types/domain'

export type ExerciseKind =
  | 'word_bank'
  | 'multiple_choice'
  | 'listening'
  | 'matching_pairs'
  | 'forced_output'

export interface ExercisePrompt {
  id: string
  kind: ExerciseKind
  lexemeId: string
  promptText: string
  targetText: string
  choices?: string[]
}

export interface ExerciseSessionSummary {
  nodeId: string
  xpEarned: number
  mistakeLexemeIds: string[]
  completedAt: string
}

export interface ExerciseEngine {
  buildStubPreview(lexemes: Lexeme[]): ExercisePrompt[]
}

export const exerciseEngine: ExerciseEngine = {
  buildStubPreview(lexemes: Lexeme[]): ExercisePrompt[] {
    return lexemes.slice(0, 3).map((lexeme, idx) => ({
      id: `preview-${idx}-${lexeme.id}`,
      kind: idx === 0 ? 'word_bank' : idx === 1 ? 'multiple_choice' : 'forced_output',
      lexemeId: lexeme.id,
      promptText: lexeme.swedish,
      targetText: lexeme.english,
    }))
  },
}
