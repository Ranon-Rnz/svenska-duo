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
  | 'subordinate_order'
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
  subordinate_order: 'tiles',
  type_word: 'typing',
  type_cloze: 'typing',
}

export interface LevelProfile {
  /** Lesson steps 1 / 2 / 3. Step 1 leaves room for up to three intro cards. */
  lesson: readonly [readonly ExerciseSlot[], readonly ExerciseSlot[], readonly ExerciseSlot[]]
  /** Unit review and chest sessions. */
  review: readonly ExerciseSlot[]
}

/**
 * Share of graded exercises over the three lesson steps, in percent.
 * Kept next to the slots below; a test checks that the slots match it.
 */
export const TARGET_SKILL_MIX: Record<'A0' | 'A1' | 'A2', Record<SkillGroup, number>> = {
  A0: { listening: 55, choice: 35, tiles: 10, typing: 0 },
  A1: { listening: 20, choice: 35, tiles: 30, typing: 15 },
  A2: { listening: 30, choice: 15, tiles: 25, typing: 30 },
}

const LEVEL_PROFILES: Record<'A0' | 'A1' | 'A2', LevelProfile> = {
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
  // Recognition and first own sentences, one or two typed words.
  A1: {
    lesson: [
      [
        'choose_translation', 'listen_word', 'match', 'tiles_swedish',
        'choose_swedish', 'tiles_translation', 'choose_translation', 'type_word',
      ],
      [
        'listen_tiles', 'choose_translation', 'match', 'tiles_swedish', 'choose_swedish',
        'tiles_translation', 'choose_translation', 'listen_word', 'tiles_swedish',
        'choose_swedish', 'type_word',
      ],
      [
        'tiles_swedish', 'listen_tiles', 'choose_swedish', 'tiles_swedish', 'match',
        'listen_word', 'tiles_translation', 'tiles_swedish',
        'type_word', 'type_cloze', 'type_word',
      ],
    ],
    review: [
      'choose_translation', 'listen_word', 'match', 'tiles_swedish', 'choose_swedish',
      'tiles_translation', 'listen_tiles', 'tiles_swedish', 'type_word', 'type_cloze',
    ],
  },
  // Active recall: whole phrases by ear and by hand, subordinate clauses.
  A2: {
    lesson: [
      [
        'choose_translation', 'listen_word', 'match', 'tiles_swedish',
        'listen_tiles', 'tiles_swedish', 'type_word', 'type_cloze',
      ],
      [
        'listen_tiles', 'tiles_swedish', 'choose_swedish', 'listen_word', 'match',
        'tiles_swedish', 'listen_tiles', 'tiles_translation',
        'type_word', 'type_cloze', 'type_word',
      ],
      [
        'tiles_swedish', 'listen_tiles', 'subordinate_order', 'listen_word',
        'tiles_swedish', 'listen_tiles', 'listen_word',
        'type_word', 'type_cloze', 'type_word', 'type_cloze',
      ],
    ],
    review: [
      'listen_tiles', 'tiles_swedish', 'match', 'listen_word', 'tiles_swedish',
      'choose_swedish', 'listen_tiles', 'type_word', 'type_cloze', 'type_word',
    ],
  },
}

/** B1 content does not exist yet and would train like A2. */
export function getLevelProfile(level: CefrLevel): LevelProfile {
  return LEVEL_PROFILES[level === 'B1' ? 'A2' : level]
}

export const WEAK_DRILL_SLOTS: readonly ExerciseSlot[] = [
  'tiles_translation', 'listen_word', 'match', 'tiles_swedish', 'choose_swedish',
  'listen_tiles', 'tiles_swedish', 'type_cloze', 'type_word', 'type_cloze',
]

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
