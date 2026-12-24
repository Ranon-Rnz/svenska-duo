import type { CefrLevel } from '../types/domain'

/**
 * One slot of a lesson. The engine turns slots into exercises and swaps a slot for the
 * closest available kind when the node has no material for it.
 */
export type ExerciseSlot =
  | 'sound'
  | 'article'
  | 'choose_translation'
  | 'choose_swedish'
  | 'listen_word'
  | 'listen_tiles'
  | 'match'
  | 'tiles_swedish'
  | 'tiles_translation'
  | 'type_word'
  | 'type_cloze'

export type SkillGroup = 'listening' | 'choice' | 'tiles' | 'typing'

export const SLOT_SKILL_GROUP: Record<ExerciseSlot, SkillGroup> = {
  sound: 'listening',
  listen_word: 'listening',
  listen_tiles: 'listening',
  article: 'choice',
  choose_translation: 'choice',
  choose_swedish: 'choice',
  match: 'choice',
  tiles_swedish: 'tiles',
  tiles_translation: 'tiles',
  type_word: 'typing',
  type_cloze: 'typing',
}

export interface LevelProfile {
  /** Lesson steps 1 / 2 / 3. Step 1 leaves room for up to three intro cards. */
  lesson: readonly [readonly ExerciseSlot[], readonly ExerciseSlot[], readonly ExerciseSlot[]]
  /** Unit review and chest sessions. */
  review: readonly ExerciseSlot[]
}

export const LEVEL_PROFILES: Partial<Record<CefrLevel, LevelProfile>> = {
  // Sounds and letters first, no keyboard at all.
  A0: {
    lesson: [
      [
        'sound', 'choose_translation', 'sound', 'sound',
        'match', 'listen_word', 'choose_swedish', 'sound',
      ],
      [
        'sound', 'sound', 'choose_translation', 'listen_word', 'match', 'sound',
        'tiles_swedish', 'sound', 'choose_swedish', 'article', 'sound',
      ],
      [
        'sound', 'listen_word', 'choose_swedish', 'sound', 'match', 'sound',
        'tiles_swedish', 'listen_word', 'article', 'sound', 'tiles_swedish',
      ],
    ],
    review: [
      'sound', 'choose_translation', 'sound', 'article', 'match',
      'listen_word', 'sound', 'tiles_swedish', 'article', 'sound',
    ],
  },
}

const LEVEL_RANK: Record<CefrLevel, number> = { A0: 0, A1: 1, A2: 2, B1: 3 }

export function isAtMostLevel(level: CefrLevel, max: CefrLevel): boolean {
  return LEVEL_RANK[level] <= LEVEL_RANK[max]
}

/** The level of a session is the highest level among its own words. */
export function resolveSessionLevel(levels: readonly CefrLevel[]): CefrLevel {
  return levels.reduce<CefrLevel>(
    (max, level) => (LEVEL_RANK[level] > LEVEL_RANK[max] ? level : max),
    'A0',
  )
}
