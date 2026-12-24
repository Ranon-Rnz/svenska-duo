export type V2DrillCategory = 'v2_fronting' | 'biff' | 'indirect_question' | 'reflexive'

export interface V2DrillSlots {
  slot1: string
  slot2Verb: string
  slot3Subject: string
  rest: string
}

export interface V2DrillItem {
  id: string
  category?: V2DrillCategory
  neutralSv: string
  frontedStarter: string
  targetSv: string
  targetTokens: string[]
  en: string
  ru?: string
  slots: V2DrillSlots
  audioFile: string
}

export interface V2TileToken {
  id: string
  text: string
}

export interface V2Question {
  id: string
  drill: V2DrillItem
  bankTokens: V2TileToken[]
}

export interface V2GradeResult {
  correct: boolean
  isV2InversionMistake: boolean
  isBiffMistake?: boolean
  isIndirectOrderMistake?: boolean
  expectedSentence: string
  submittedSentence: string
}

const EDGE_PUNCTUATION_RE = /^[.,!?;:"'()—–-]+|[.,!?;:"'()—–-]+$/g

export function normalizeV2Token(token: string): string {
  return token.trim().replace(EDGE_PUNCTUATION_RE, '').toLowerCase()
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

function shuffleTokensEnsuringDiff(
  tokens: readonly string[],
  drillId: string,
  rng: () => number,
): V2TileToken[] {
  const indexed: V2TileToken[] = tokens.map((text, idx) => ({
    id: `${drillId}-tok-${idx}`,
    text,
  }))
  if (indexed.length <= 1) return indexed

  const targetNormalized = tokens.map(normalizeV2Token).join(' ')
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const copy = [...indexed]
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1))
      const tmp = copy[i]
      copy[i] = copy[j]
      copy[j] = tmp
    }
    const candidateNormalized = copy.map((t) => normalizeV2Token(t.text)).join(' ')
    if (candidateNormalized !== targetNormalized) {
      return copy
    }
  }

  // Deterministic swap fallback if PRNG accidentally matched exact order
  const fallback = [...indexed]
  const tmp = fallback[0]
  fallback[0] = fallback[1]
  fallback[1] = tmp
  return fallback
}

export function generateV2Session(
  drills: readonly V2DrillItem[],
  count: number = 8,
  seed: string = String(Date.now()),
): V2Question[] {
  if (drills.length === 0 || count <= 0) return []
  const rng = createPrng(seed)

  const shuffledDrills = [...drills]
  for (let i = shuffledDrills.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = shuffledDrills[i]
    shuffledDrills[i] = shuffledDrills[j]
    shuffledDrills[j] = tmp
  }

  const chosen = shuffledDrills.slice(0, Math.min(count, shuffledDrills.length))
  return chosen.map((drill, index) => ({
    id: `v2q-${index}-${drill.id}`,
    drill,
    bankTokens: shuffleTokensEnsuringDiff(drill.targetTokens, drill.id, rng),
  }))
}

const BIFF_ADVERBS = new Set([
  'inte',
  'alltid',
  'aldrig',
  'ofta',
  'redan',
  'gärna',
  'kanske',
  'faktiskt',
  'verkligen',
  'förmodligen',
  'egentligen',
])

export function gradeV2Assembly(
  drill: V2DrillItem,
  selectedTokens: readonly string[],
): V2GradeResult {
  const expectedNormalized = drill.targetTokens.map(normalizeV2Token)
  const submittedNormalized = selectedTokens
    .map(normalizeV2Token)
    .filter((t) => t.length > 0)

  const correct =
    expectedNormalized.length === submittedNormalized.length &&
    expectedNormalized.every((tok, idx) => tok === submittedNormalized[idx])

  const category: V2DrillCategory = drill.category ?? 'v2_fronting'
  let isV2InversionMistake = false
  let isBiffMistake: boolean | undefined
  let isIndirectOrderMistake: boolean | undefined

  if (!correct && submittedNormalized.length >= 3) {
    const slot1Tokens = drill.slots.slot1
      .split(/\s+/)
      .map(normalizeV2Token)
      .filter(Boolean)
    const verbNorm = normalizeV2Token(drill.slots.slot2Verb)
    const subjNorm = normalizeV2Token(drill.slots.slot3Subject)

    const startsWithSlot1 =
      slot1Tokens.length > 0 &&
      slot1Tokens.every((tok, i) => submittedNormalized[i] === tok)

    const clauseTokens = startsWithSlot1
      ? submittedNormalized.slice(slot1Tokens.length)
      : submittedNormalized
    const expectedClause = startsWithSlot1
      ? expectedNormalized.slice(slot1Tokens.length)
      : expectedNormalized

    if (category === 'v2_fronting') {
      if (
        startsWithSlot1 &&
        clauseTokens[0] === subjNorm &&
        clauseTokens.includes(verbNorm)
      ) {
        isV2InversionMistake = true
      }
    } else if (category === 'biff') {
      const verbIdx = clauseTokens.indexOf(verbNorm)
      const biffAdv = expectedClause.find((tok) => BIFF_ADVERBS.has(tok))
      const advIdx = biffAdv ? clauseTokens.indexOf(biffAdv) : -1
      isBiffMistake = verbIdx >= 0 && advIdx >= 0 && verbIdx < advIdx
    } else if (category === 'indirect_question') {
      const verbIdx = clauseTokens.indexOf(verbNorm)
      const subjIdx = clauseTokens.indexOf(subjNorm)
      isIndirectOrderMistake = verbIdx >= 0 && subjIdx >= 0 && verbIdx < subjIdx
    }
  }

  return {
    correct,
    isV2InversionMistake,
    ...(isBiffMistake !== undefined ? { isBiffMistake } : {}),
    ...(isIndirectOrderMistake !== undefined ? { isIndirectOrderMistake } : {}),
    expectedSentence: drill.targetSv,
    submittedSentence: selectedTokens.join(' '),
  }
}

export function computeV2RoundXp(
  correctCount: number,
  totalCount: number,
): number {
  if (totalCount <= 0) return 0
  const accuracy = Math.round((correctCount / totalCount) * 100)
  return accuracy >= 80 ? 25 : 15
}
