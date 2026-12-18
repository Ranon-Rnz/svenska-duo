import type { FSRSCardRecord, Lexeme } from '../types/domain'

export type NounGender = 'en' | 'ett'

export interface EnEttCardItem {
  lexeme: Lexeme
  promptWord: string
  gender: NounGender
  definiteForm: string | null
  fullIndefiniteForm: string
}

export function stripSwedishArticle(sv: string): string {
  return sv.trim().replace(/^(en|ett)\s+/i, '').trim()
}

export function formatEnEttFullForm(lexeme: Lexeme): string {
  const bare = stripSwedishArticle(lexeme.sv)
  if (lexeme.gender === 'en' || lexeme.gender === 'ett') {
    return `${lexeme.gender} ${bare}`
  }
  return bare
}

export function buildEnEttNounPool(
  lexemes: readonly Lexeme[],
  cards: readonly FSRSCardRecord[],
  unlockedUnitIds: ReadonlySet<string>,
  exploreMode: boolean = false,
): Lexeme[] {
  const allGenderNouns = lexemes.filter(
    (lex): lex is Lexeme & { gender: NounGender } =>
      lex.gender === 'en' || lex.gender === 'ett',
  )
  if (allGenderNouns.length === 0) return []
  if (exploreMode) return allGenderNouns

  const seenCardIds = new Set(
    cards.filter((c) => c.reps > 0).map((c) => c.lexemeId),
  )

  const unlockedPool = allGenderNouns.filter(
    (lex) => unlockedUnitIds.has(lex.unitId) || seenCardIds.has(lex.id),
  )

  // Graceful fallback to full A0+A1 noun pool when fewer than 8 nouns are unlocked/learned.
  return unlockedPool.length >= 8 ? unlockedPool : allGenderNouns
}

function hashSeed(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function createPrng(seed: string): () => number {
  let a = hashSeed(seed) || 0x9e3779b9
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffleWithPrng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy
}

export function generateEnEttQueue(
  pool: readonly Lexeme[],
  count: number = 80,
  seed: string = String(Date.now()),
): EnEttCardItem[] {
  const validPool = pool.filter(
    (lex): lex is Lexeme & { gender: NounGender } =>
      lex.gender === 'en' || lex.gender === 'ett',
  )
  if (validPool.length === 0 || count <= 0) return []

  const rng = createPrng(seed)
  const queue: EnEttCardItem[] = []
  let prevId = ''

  while (queue.length < count) {
    const batch = shuffleWithPrng(validPool, rng)
    if (batch.length > 1 && batch[0].id === prevId) {
      const swapIdx = 1 + Math.floor(rng() * (batch.length - 1))
      const tmp = batch[0]
      batch[0] = batch[swapIdx]
      batch[swapIdx] = tmp
    }
    for (const lex of batch) {
      if (queue.length >= count) break
      const promptWord = stripSwedishArticle(lex.sv)
      queue.push({
        lexeme: lex,
        promptWord,
        gender: lex.gender,
        definiteForm: lex.inflections?.definite ?? null,
        fullIndefiniteForm: `${lex.gender} ${promptWord}`,
      })
      prevId = lex.id
    }
  }

  return queue
}

export function computeEnEttRoundXp(
  correctCount: number,
  attemptsCount: number,
): number {
  if (attemptsCount <= 0 || correctCount <= 0) return 0
  const accuracy = Math.round((correctCount / attemptsCount) * 100)
  const bonus = accuracy >= 85 && correctCount >= 5 ? 5 : 0
  return Math.max(5, Math.min(45, correctCount * 2 + bonus))
}
