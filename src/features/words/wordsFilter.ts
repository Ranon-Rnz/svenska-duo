import type { CourseUnit, FSRSCardRecord, Lexeme, WordMasteryBucket } from '../../core/types/domain'

export type WordStatusFilter = 'all' | Exclude<WordMasteryBucket, 'new'>
export type WordLevelFilter = 'all' | 'A0' | 'A1' | 'A2'
export type WordCategoryFilter = 'all' | 'en' | 'ett' | 'verb' | 'other'
export type WordSort = 'course' | 'alphabet' | 'weak' | 'recent'

export interface WordsFilterState {
  level: WordLevelFilter
  category: WordCategoryFilter
  sort: WordSort
}

export const DEFAULT_WORDS_FILTER: WordsFilterState = {
  level: 'all',
  category: 'all',
  sort: 'course',
}

export function isWordsFilterActive(state: WordsFilterState): boolean {
  return (
    state.level !== DEFAULT_WORDS_FILTER.level ||
    state.category !== DEFAULT_WORDS_FILTER.category ||
    state.sort !== DEFAULT_WORDS_FILTER.sort
  )
}

export function getWordCategory(lexeme: Lexeme): Exclude<WordCategoryFilter, 'all'> {
  if (lexeme.partOfSpeech === 'verb') return 'verb'
  if (lexeme.partOfSpeech === 'noun' && lexeme.gender) return lexeme.gender
  return 'other'
}

/** Position of each word on the learning path. `units` must come in course order. */
export function buildCourseOrder(units: readonly CourseUnit[]): Map<string, number> {
  const order = new Map<string, number>()
  for (const unit of units) {
    for (const node of [...unit.nodes].sort((a, b) => a.order - b.order)) {
      for (const id of node.lexemeIds) {
        if (!order.has(id)) order.set(id, order.size)
      }
    }
  }
  return order
}

const swedishCollator = new Intl.Collator('sv')
const alphabetKey = (lexeme: Lexeme) => lexeme.sv.replace(/^(en|ett|att)\s+/i, '')

function matchesQuery(lexeme: Lexeme, query: string): boolean {
  const has = (value: string | null | undefined) => Boolean(value?.toLowerCase().includes(query))
  return (
    has(lexeme.sv) ||
    has(lexeme.en) ||
    has(lexeme.ru) ||
    Object.values(lexeme.inflections).some(has) ||
    lexeme.chunks.some((chunk) => has(chunk.sv) || has(chunk.en) || has(chunk.ru))
  )
}

export interface SelectWordsInput {
  lexemes: readonly Lexeme[]
  cardByLexemeId: ReadonlyMap<string, FSRSCardRecord>
  courseOrder: ReadonlyMap<string, number>
  status: WordStatusFilter
  filter: WordsFilterState
  query: string
}

export function selectWords({
  lexemes,
  cardByLexemeId,
  courseOrder,
  status,
  filter,
  query,
}: SelectWordsInput): Lexeme[] {
  const normalizedQuery = query.trim().toLowerCase()
  const selected = lexemes.filter(
    (lexeme) =>
      (status === 'all' || (cardByLexemeId.get(lexeme.id)?.bucket ?? 'new') === status) &&
      (filter.level === 'all' || lexeme.cefr === filter.level) &&
      (filter.category === 'all' || getWordCategory(lexeme) === filter.category) &&
      (!normalizedQuery || matchesQuery(lexeme, normalizedQuery)),
  )

  const position = (lexeme: Lexeme) => courseOrder.get(lexeme.id) ?? Number.MAX_SAFE_INTEGER
  const byCourse = (a: Lexeme, b: Lexeme) => position(a) - position(b)
  if (filter.sort === 'alphabet') {
    return selected.sort((a, b) => swedishCollator.compare(alphabetKey(a), alphabetKey(b)))
  }
  if (filter.sort === 'course') return selected.sort(byCourse)

  // Both remaining orders are about practised words; untouched ones follow in course order.
  return selected.sort((a, b) => {
    const cardA = cardByLexemeId.get(a.id)
    const cardB = cardByLexemeId.get(b.id)
    const seenA = Boolean(cardA && cardA.reps > 0)
    const seenB = Boolean(cardB && cardB.reps > 0)
    if (!cardA || !cardB || !seenA || !seenB) {
      return Number(seenB) - Number(seenA) || byCourse(a, b)
    }
    if (filter.sort === 'recent') {
      return (cardB.lastReview ?? '').localeCompare(cardA.lastReview ?? '') || byCourse(a, b)
    }
    return (
      Number(cardB.bucket === 'weak') - Number(cardA.bucket === 'weak') ||
      cardA.strengthPercent - cardB.strengthPercent ||
      byCourse(a, b)
    )
  })
}
