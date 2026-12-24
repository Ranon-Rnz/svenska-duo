import type { Lexeme, SoundItem, SoundKey } from '../types/domain'

export type SoundChoiceMode =
  | 'hear_letter'
  | 'which_sound'
  | 'missing_letter'
  | 'vowel_length'
  | 'hear_word'
  | 'article'

export interface SoundChoiceOption {
  id: string
  /** Swedish text of the option; empty when the label comes from `labelKey`. */
  text: string
  /** i18n suffix under `lesson.sound`. */
  labelKey?: string
}

export interface SoundChoiceExercise {
  id: string
  kind: 'sound_choice'
  mode: SoundChoiceMode
  /** Empty for pure sound items: letters and sounds have no FSRS card. */
  lexemeId: string
  promptText: string
  targetText: string
  /** Letters inside `promptText` to highlight. */
  highlight?: string
  /** Source of the translation shown under the word. */
  meaning?: SoundItem | Lexeme
  audioTextSv: string
  audioFile: string
  /** The recording contains the answer, so it only plays after checking. */
  audioAfterCheck?: boolean
  options: SoundChoiceOption[]
  correctOptionId: string
}

type Shuffle = <T>(items: readonly T[]) => T[]

const SIMILAR_SOUNDS: Record<SoundKey, readonly SoundKey[]> = {
  sj: ['tj', 'sk-hard'],
  tj: ['sj', 'k-hard'],
  j: ['g-hard', 'tj'],
  'k-hard': ['tj', 'g-hard'],
  'g-hard': ['j', 'k-hard'],
  'sk-hard': ['sj', 'k-hard'],
}

function buildChoice(
  id: string,
  correct: Omit<SoundChoiceOption, 'id'>,
  wrong: ReadonlyArray<Omit<SoundChoiceOption, 'id'>>,
  shuffle: Shuffle,
): Pick<SoundChoiceExercise, 'options' | 'correctOptionId'> {
  const correctOptionId = `${id}-opt-correct`
  return {
    correctOptionId,
    options: shuffle([
      { ...correct, id: correctOptionId },
      ...wrong.map((option, idx) => ({ ...option, id: `${id}-opt-d${idx}` })),
    ]),
  }
}

/** `variant` alternates the two question types available for one sound item. */
export function buildSoundExercise(
  id: string,
  item: SoundItem,
  variant: number,
  shuffle: Shuffle,
): SoundChoiceExercise {
  const base = {
    id,
    kind: 'sound_choice' as const,
    lexemeId: '',
    targetText: item.text,
    audioTextSv: item.text,
    audioFile: item.audioFile,
  }
  const wrongTexts = item.confusables.map((text) => ({ text }))

  if (item.kind === 'letter') {
    return {
      ...base,
      mode: 'hear_letter',
      promptText: '',
      ...buildChoice(id, { text: item.text }, wrongTexts, shuffle),
    }
  }

  if (item.kind === 'length') {
    if (variant % 2 === 0) {
      return {
        ...base,
        mode: 'hear_word',
        promptText: '',
        meaning: item,
        ...buildChoice(id, { text: item.text }, wrongTexts, shuffle),
      }
    }
    const isLong = item.vowelLength === 'long'
    return {
      ...base,
      mode: 'vowel_length',
      promptText: '',
      meaning: item,
      ...buildChoice(
        id,
        { text: '', labelKey: isLong ? 'length.long' : 'length.short' },
        [{ text: '', labelKey: isLong ? 'length.short' : 'length.long' }],
        shuffle,
      ),
    }
  }

  const grapheme = item.grapheme ?? ''
  if (item.soundKey && variant % 2 === 0) {
    return {
      ...base,
      mode: 'which_sound',
      promptText: item.text,
      highlight: grapheme,
      meaning: item,
      ...buildChoice(
        id,
        { text: '', labelKey: `keys.${item.soundKey}` },
        SIMILAR_SOUNDS[item.soundKey].map((key) => ({ text: '', labelKey: `keys.${key}` })),
        shuffle,
      ),
    }
  }

  return {
    ...base,
    mode: 'missing_letter',
    promptText: item.text.replace(grapheme, '_'),
    meaning: item,
    ...buildChoice(id, { text: grapheme }, wrongTexts, shuffle),
  }
}

export function canBuildArticleExercise(lexeme: Lexeme): boolean {
  return Boolean(lexeme.gender) && /^(en|ett)\s/i.test(lexeme.sv)
}

export function buildArticleExercise(id: string, lexeme: Lexeme): SoundChoiceExercise {
  return {
    id,
    kind: 'sound_choice',
    mode: 'article',
    lexemeId: lexeme.id,
    promptText: `_ ${lexeme.sv.replace(/^(en|ett)\s+/i, '')}`,
    targetText: lexeme.sv,
    meaning: lexeme,
    audioTextSv: lexeme.sv,
    audioFile: lexeme.audioFile,
    audioAfterCheck: true,
    options: [
      { id: `${id}-en`, text: 'en' },
      { id: `${id}-ett`, text: 'ett' },
    ],
    correctOptionId: `${id}-${lexeme.gender}`,
  }
}
