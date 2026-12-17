import type {
  FSRSCardRecord,
  LessonNodeSpec,
  Lexeme,
  PhraseChunk,
} from '../types/domain'

export type ExerciseMode = 'lesson' | 'unit_review' | 'weak_drill'

export type ExerciseKind =
  | 'intro'
  | 'multiple_choice'
  | 'tile_assembly'
  | 'listening'
  | 'match_pairs'
  | 'type_answer'

export type ExerciseDirection = 'sv_to_en' | 'en_to_sv'

export interface ExerciseChoiceOption {
  id: string
  text: string
  audioTextSv?: string
  audioFile?: string
}

export interface TileToken {
  id: string
  text: string
}

export interface MatchPairEntry {
  pairId: string
  lexemeId: string
  sv: string
  en: string
  audioFile: string
}

export interface MatchLeftItem {
  id: string
  pairId: string
  lexemeId: string
  text: string
  audioFile: string
}

export interface MatchRightItem {
  id: string
  pairId: string
  lexemeId: string
  text: string
}

interface BaseExerciseItem {
  id: string
  kind: ExerciseKind
  lexemeId: string
  promptText: string
  targetText: string
  audioTextSv?: string
  audioFile?: string
}

export interface IntroExercise extends BaseExerciseItem {
  kind: 'intro'
  lexeme: Lexeme
  chunk: PhraseChunk
  inflectionsSummary: string | null
}

export interface MultipleChoiceExercise extends BaseExerciseItem {
  kind: 'multiple_choice'
  direction: ExerciseDirection
  promptSubtext?: string
  options: ExerciseChoiceOption[]
  correctOptionId: string
  revealAudioOnConfirm?: boolean
}

export interface TileAssemblyExercise extends BaseExerciseItem {
  kind: 'tile_assembly'
  direction: ExerciseDirection
  sourceSentence: string
  targetSentence: string
  correctTokens: string[]
  bankTokens: TileToken[]
}

export interface ListeningExercise extends BaseExerciseItem {
  kind: 'listening'
  variant: 'multiple_choice' | 'tile_assembly'
  audioTextSv: string
  audioFile: string
  options?: ExerciseChoiceOption[]
  correctOptionId?: string
  correctTokens?: string[]
  bankTokens?: TileToken[]
}

export interface MatchPairsExercise extends BaseExerciseItem {
  kind: 'match_pairs'
  pairs: MatchPairEntry[]
  leftItems: MatchLeftItem[]
  rightItems: MatchRightItem[]
}

export interface TypeAnswerExercise extends BaseExerciseItem {
  kind: 'type_answer'
  variant: 'translate_en_to_sv' | 'cloze_sv'
  promptEn: string
  clozeBefore?: string
  clozeAfter?: string
  acceptedAnswers: string[]
  primaryAnswer: string
  literalNote?: string
}

export type ExerciseItem =
  | IntroExercise
  | MultipleChoiceExercise
  | TileAssemblyExercise
  | ListeningExercise
  | MatchPairsExercise
  | TypeAnswerExercise

export interface GenerateLessonSessionInput {
  mode: ExerciseMode
  targetLexemes: Lexeme[]
  allLexemes: Lexeme[]
  cardMap: Map<string, FSRSCardRecord> | Record<string, FSRSCardRecord>
  reviewPoolLexemes?: Lexeme[]
  seed?: string | number
  targetCount?: number
}

export type TypedAnswerMatchQuality = 'exact' | 'accent_tip' | 'typo' | 'wrong'

export interface TypedAnswerGradeResult {
  correct: boolean
  usedAccentFallback: boolean
  matchedAnswer: string
  accentTip?: string
  usedTypoFallback?: boolean
  typoTip?: string
  matchQuality?: TypedAnswerMatchQuality
}

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG (Mulberry32)
// ---------------------------------------------------------------------------

function hashSeed(seed: string | number): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return seed >>> 0
  }
  const str = String(seed)
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function createPrng(seed: string | number): () => number {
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
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

// ---------------------------------------------------------------------------
// Text Normalization, Tile Tokenization & Answer Grading
// ---------------------------------------------------------------------------

const EDGE_PUNCTUATION_RE = /^[.,!?;:"'()—–-]+|[.,!?;:"'()—–-]+$/g
const TRAILING_PUNCTUATION_RE = /[.,!?;:]+$/g

export function normalizeTileToken(token: string): string {
  return token.trim().replace(EDGE_PUNCTUATION_RE, '').toLowerCase()
}

export function tokenizeSentence(sentence: string): string[] {
  return sentence
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(EDGE_PUNCTUATION_RE, ''))
    .filter((part) => part.length > 0)
}

export function gradeTileAssembly(
  selectedTokens: readonly string[],
  correctTokens: readonly string[],
): boolean {
  if (selectedTokens.length !== correctTokens.length || correctTokens.length === 0) {
    return false
  }
  for (let i = 0; i < correctTokens.length; i += 1) {
    if (normalizeTileToken(selectedTokens[i]) !== normalizeTileToken(correctTokens[i])) {
      return false
    }
  }
  return true
}

export function normalizeTypedAnswer(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(TRAILING_PUNCTUATION_RE, '')
    .trim()
    .toLowerCase()
}

export function foldSwedishDiacritics(input: string): string {
  return input
    .replace(/[åä]/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/[ÅÄ]/g, 'A')
    .replace(/Ö/g, 'O')
    .replace(/é/g, 'e')
    .replace(/É/g, 'E')
}

export function buildAcceptedAnswers(lexeme: Lexeme): string[] {
  const answers = new Set<string>()
  const primary = lexeme.sv.trim()
  if (primary) {
    answers.add(primary)
  }

  // Also accept bare stem when lexeme starts with en / ett / att
  const bare = primary.replace(/^(en|ett|att)\s+/i, '').trim()
  if (bare && bare.toLowerCase() !== primary.toLowerCase()) {
    answers.add(bare)
  }

  // Handle slash variants if any exist in future units (e.g. "de / dom")
  if (primary.includes('/')) {
    for (const part of primary.split('/')) {
      const cleaned = part.trim()
      if (cleaned) answers.add(cleaned)
    }
  }

  return [...answers]
}

export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  )

  for (let i = 0; i <= m; i += 1) dp[i][0] = i
  for (let j = 0; j <= n; j += 1) dp[0][j] = j

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      )
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        best = Math.min(best, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = best
    }
  }

  return dp[m][n]
}

export function gradeTypedAnswer(
  userInput: string,
  acceptedAnswers: readonly string[],
): TypedAnswerGradeResult {
  const primaryAnswer = acceptedAnswers[0] ?? ''
  const normalizedUser = normalizeTypedAnswer(userInput)
  if (!normalizedUser) {
    return {
      correct: false,
      usedAccentFallback: false,
      matchedAnswer: primaryAnswer,
    }
  }

  const compactUser = normalizedUser.replace(/\s+/g, '')

  // 1. Exact normalized match (including compound space differences like "hej då" <-> "hejdå")
  for (const candidate of acceptedAnswers) {
    const normalizedCandidate = normalizeTypedAnswer(candidate)
    if (normalizedCandidate === normalizedUser) {
      return {
        correct: true,
        usedAccentFallback: false,
        matchedAnswer: candidate,
      }
    }
    const compactCandidate = normalizedCandidate.replace(/\s+/g, '')
    if (compactCandidate.length >= 4 && compactCandidate === compactUser) {
      return {
        correct: true,
        usedAccentFallback: false,
        matchedAnswer: candidate,
      }
    }
  }

  // 2. Diacritic-folded match (å/ä -> a, ö -> o), including compound spacing
  const foldedUser = foldSwedishDiacritics(normalizedUser)
  const foldedCompactUser = foldedUser.replace(/\s+/g, '')
  for (const candidate of acceptedAnswers) {
    const normalizedCandidate = normalizeTypedAnswer(candidate)
    const foldedCandidate = foldSwedishDiacritics(normalizedCandidate)
    if (foldedCandidate === foldedUser) {
      return {
        correct: true,
        usedAccentFallback: true,
        matchedAnswer: candidate,
        accentTip: candidate,
        matchQuality: 'accent_tip',
      }
    }
    const foldedCompactCandidate = foldedCandidate.replace(/\s+/g, '')
    if (
      foldedCompactCandidate.length >= 4 &&
      foldedCompactCandidate === foldedCompactUser
    ) {
      return {
        correct: true,
        usedAccentFallback: true,
        matchedAnswer: candidate,
        accentTip: candidate,
        matchQuality: 'accent_tip',
      }
    }
  }

  // 3. Generous typo tolerance (Damerau-Levenshtein: 1 edit for len >= 4, 2 edits for len >= 12)
  // Short words (len <= 3 like ja, nej, en, ett, du, vi) never forgive typos.
  for (const candidate of acceptedAnswers) {
    const normalizedCandidate = normalizeTypedAnswer(candidate)
    const bareLength = normalizedCandidate
      .replace(/^(en|ett|att)\s+/i, '')
      .trim().length
    if (bareLength < 4 || normalizedUser.length < 3) {
      continue
    }

    const maxEdits = bareLength >= 12 ? 2 : 1
    const foldedCandidate = foldSwedishDiacritics(normalizedCandidate)

    const distExact = damerauLevenshtein(normalizedUser, normalizedCandidate)
    const distFolded = damerauLevenshtein(foldedUser, foldedCandidate)
    const distCompactFolded =
      normalizedCandidate.includes(' ') || normalizedUser.includes(' ')
        ? damerauLevenshtein(
            foldedCompactUser,
            foldedCandidate.replace(/\s+/g, ''),
          )
        : Number.POSITIVE_INFINITY

    const bestDist = Math.min(distExact, distFolded, distCompactFolded)
    if (bestDist <= maxEdits) {
      return {
        correct: true,
        usedAccentFallback: false,
        usedTypoFallback: true,
        matchedAnswer: candidate,
        typoTip: candidate,
        matchQuality: 'typo',
      }
    }
  }

  return {
    correct: false,
    usedAccentFallback: false,
    matchedAnswer: primaryAnswer,
    matchQuality: 'wrong',
  }
}

// ---------------------------------------------------------------------------
// Lexeme Formatting & Exercise Builders
// ---------------------------------------------------------------------------

export function formatLexemeInflections(lexeme: Lexeme): string | null {
  const inf = lexeme.inflections
  const parts: string[] = []
  if (lexeme.partOfSpeech === 'noun') {
    parts.push(lexeme.sv)
    if (inf.definite) parts.push(inf.definite)
    if (inf.plural) parts.push(inf.plural)
    if (inf.definitePlural) parts.push(inf.definitePlural)
  } else if (lexeme.partOfSpeech === 'verb') {
    parts.push(lexeme.sv)
    if (inf.present) parts.push(inf.present)
    if (inf.past) parts.push(inf.past)
    if (inf.supine) parts.push(inf.supine)
    if (inf.imperative) parts.push(inf.imperative)
  } else if (lexeme.partOfSpeech === 'adjective') {
    parts.push(lexeme.sv)
    if (inf.neuter) parts.push(inf.neuter)
    if (inf.pluralAdj) parts.push(inf.pluralAdj)
  }
  return parts.length > 1 ? parts.join(' · ') : null
}

function getCard(
  cardMap: Map<string, FSRSCardRecord> | Record<string, FSRSCardRecord>,
  lexemeId: string,
): FSRSCardRecord | undefined {
  return cardMap instanceof Map ? cardMap.get(lexemeId) : cardMap[lexemeId]
}

function isUnseenLexeme(card: FSRSCardRecord | undefined): boolean {
  return !card || card.state === 0 || card.reps === 0
}

function buildLookupBySv(allLexemes: readonly Lexeme[]): Map<string, Lexeme> {
  const map = new Map<string, Lexeme>()
  for (const lex of allLexemes) {
    map.set(lex.sv.trim().toLowerCase(), lex)
  }
  return map
}

function pickEnglishDistractors(
  target: Lexeme,
  allLexemes: readonly Lexeme[],
  svLookup: Map<string, Lexeme>,
  rng: () => number,
): string[] {
  const chosen: string[] = []
  const seen = new Set<string>([target.en.trim().toLowerCase()])

  // First try mapping Swedish distractors to their English equivalents
  for (const svDist of target.distractors) {
    if (chosen.length >= 3) break
    const matched = svLookup.get(svDist.trim().toLowerCase())
    if (matched) {
      const normEn = matched.en.trim().toLowerCase()
      if (!seen.has(normEn)) {
        seen.add(normEn)
        chosen.push(matched.en)
      }
    }
  }

  // Fallback to same-unit or same-POS lexemes, then any lexemes
  const pool = shuffleWithPrng(
    allLexemes.filter((l) => l.id !== target.id),
    rng,
  ).sort((a, b) => {
    const aScore =
      (a.unitId === target.unitId ? 2 : 0) +
      (a.partOfSpeech === target.partOfSpeech ? 1 : 0)
    const bScore =
      (b.unitId === target.unitId ? 2 : 0) +
      (b.partOfSpeech === target.partOfSpeech ? 1 : 0)
    return bScore - aScore
  })

  for (const candidate of pool) {
    if (chosen.length >= 3) break
    const normEn = candidate.en.trim().toLowerCase()
    if (!seen.has(normEn)) {
      seen.add(normEn)
      chosen.push(candidate.en)
    }
  }

  return chosen.slice(0, 3)
}

function pickSwedishDistractors(
  target: Lexeme,
  allLexemes: readonly Lexeme[],
  svLookup: Map<string, Lexeme>,
  rng: () => number,
): Array<{ sv: string; audioFile?: string }> {
  const chosen: Array<{ sv: string; audioFile?: string }> = []
  const seen = new Set<string>([target.sv.trim().toLowerCase()])

  for (const svDist of target.distractors) {
    if (chosen.length >= 3) break
    const norm = svDist.trim().toLowerCase()
    if (!norm || seen.has(norm)) continue
    seen.add(norm)
    const matched = svLookup.get(norm)
    chosen.push({ sv: svDist, audioFile: matched?.audioFile })
  }

  const pool = shuffleWithPrng(
    allLexemes.filter((l) => l.id !== target.id),
    rng,
  ).sort((a, b) => {
    const aScore =
      (a.unitId === target.unitId ? 2 : 0) +
      (a.partOfSpeech === target.partOfSpeech ? 1 : 0)
    const bScore =
      (b.unitId === target.unitId ? 2 : 0) +
      (b.partOfSpeech === target.partOfSpeech ? 1 : 0)
    return bScore - aScore
  })

  for (const candidate of pool) {
    if (chosen.length >= 3) break
    const norm = candidate.sv.trim().toLowerCase()
    if (!seen.has(norm)) {
      seen.add(norm)
      chosen.push({ sv: candidate.sv, audioFile: candidate.audioFile })
    }
  }

  return chosen.slice(0, 3)
}

function buildIntroExercise(
  id: string,
  lexeme: Lexeme,
  rng: () => number,
): IntroExercise {
  const chunk =
    lexeme.chunks.length > 0
      ? lexeme.chunks[Math.floor(rng() * lexeme.chunks.length)]
      : {
          id: `${lexeme.id}-fallback`,
          sv: lexeme.sv,
          en: lexeme.en,
          audioFile: lexeme.audioFile,
        }

  return {
    id,
    kind: 'intro',
    lexemeId: lexeme.id,
    promptText: lexeme.sv,
    targetText: lexeme.en,
    audioTextSv: lexeme.sv,
    audioFile: lexeme.audioFile,
    lexeme,
    chunk,
    inflectionsSummary: formatLexemeInflections(lexeme),
  }
}

function buildMultipleChoiceExercise(
  id: string,
  lexeme: Lexeme,
  direction: ExerciseDirection,
  allLexemes: readonly Lexeme[],
  svLookup: Map<string, Lexeme>,
  rng: () => number,
): MultipleChoiceExercise {
  if (direction === 'sv_to_en') {
    const distractors = pickEnglishDistractors(lexeme, allLexemes, svLookup, rng)
    const rawOptions: ExerciseChoiceOption[] = [
      { id: `${id}-opt-correct`, text: lexeme.en },
      ...distractors.map((text, idx) => ({
        id: `${id}-opt-d${idx}`,
        text,
      })),
    ]
    return {
      id,
      kind: 'multiple_choice',
      direction,
      lexemeId: lexeme.id,
      promptText: lexeme.sv,
      promptSubtext: lexeme.ipa,
      targetText: lexeme.en,
      audioTextSv: lexeme.sv,
      audioFile: lexeme.audioFile,
      options: shuffleWithPrng(rawOptions, rng),
      correctOptionId: `${id}-opt-correct`,
    }
  }

  const distractors = pickSwedishDistractors(lexeme, allLexemes, svLookup, rng)
  const rawOptions: ExerciseChoiceOption[] = [
    {
      id: `${id}-opt-correct`,
      text: lexeme.sv,
      audioTextSv: lexeme.sv,
      audioFile: lexeme.audioFile,
    },
    ...distractors.map((d, idx) => ({
      id: `${id}-opt-d${idx}`,
      text: d.sv,
      audioTextSv: d.sv,
      audioFile: d.audioFile,
    })),
  ]

  return {
    id,
    kind: 'multiple_choice',
    direction,
    lexemeId: lexeme.id,
    promptText: lexeme.en,
    targetText: lexeme.sv,
    audioTextSv: lexeme.sv,
    audioFile: lexeme.audioFile,
    options: shuffleWithPrng(rawOptions, rng),
    correctOptionId: `${id}-opt-correct`,
    revealAudioOnConfirm: true,
  }
}

function pickDistractorTokens(
  correctTokens: readonly string[],
  language: 'sv' | 'en',
  targetLexemeId: string,
  allLexemes: readonly Lexeme[],
  rng: () => number,
  desiredCount: number = 3,
): string[] {
  const usedNorm = new Set(correctTokens.map(normalizeTileToken))
  const candidates: string[] = []

  const shuffledLexemes = shuffleWithPrng(
    allLexemes.filter((l) => l.id !== targetLexemeId),
    rng,
  )

  for (const lex of shuffledLexemes) {
    if (candidates.length >= desiredCount * 3) break
    for (const chunk of lex.chunks) {
      const tokens = tokenizeSentence(language === 'sv' ? chunk.sv : chunk.en)
      for (const tok of tokens) {
        const norm = normalizeTileToken(tok)
        if (!norm || usedNorm.has(norm)) continue
        usedNorm.add(norm)
        candidates.push(tok)
      }
    }
  }

  return shuffleWithPrng(candidates, rng).slice(0, desiredCount)
}

function buildTileAssemblyExercise(
  id: string,
  lexeme: Lexeme,
  direction: ExerciseDirection,
  allLexemes: readonly Lexeme[],
  rng: () => number,
): TileAssemblyExercise {
  const chunk =
    lexeme.chunks.length > 0
      ? lexeme.chunks[Math.floor(rng() * lexeme.chunks.length)]
      : {
          id: `${lexeme.id}-fallback`,
          sv: lexeme.sv,
          en: lexeme.en,
          audioFile: lexeme.audioFile,
        }

  const sourceSentence = direction === 'sv_to_en' ? chunk.sv : chunk.en
  const targetSentence = direction === 'sv_to_en' ? chunk.en : chunk.sv
  const targetLanguage = direction === 'sv_to_en' ? 'en' : 'sv'

  const correctTokens = tokenizeSentence(targetSentence)
  const distractors = pickDistractorTokens(
    correctTokens,
    targetLanguage,
    lexeme.id,
    allLexemes,
    rng,
    3,
  )

  const bankTokens: TileToken[] = shuffleWithPrng(
    [
      ...correctTokens.map((text, idx) => ({ id: `${id}-c${idx}`, text })),
      ...distractors.map((text, idx) => ({ id: `${id}-d${idx}`, text })),
    ],
    rng,
  )

  return {
    id,
    kind: 'tile_assembly',
    direction,
    lexemeId: lexeme.id,
    promptText: sourceSentence,
    targetText: correctTokens.join(' '),
    sourceSentence,
    targetSentence,
    audioTextSv: chunk.sv,
    audioFile: chunk.audioFile,
    correctTokens,
    bankTokens,
  }
}

function buildListeningExercise(
  id: string,
  lexeme: Lexeme,
  variant: 'multiple_choice' | 'tile_assembly',
  allLexemes: readonly Lexeme[],
  svLookup: Map<string, Lexeme>,
  rng: () => number,
): ListeningExercise {
  const chunk =
    lexeme.chunks.length > 0
      ? lexeme.chunks[Math.floor(rng() * lexeme.chunks.length)]
      : null

  if (variant === 'tile_assembly' && chunk) {
    const correctTokens = tokenizeSentence(chunk.sv)
    if (correctTokens.length >= 2) {
      const distractors = pickDistractorTokens(
        correctTokens,
        'sv',
        lexeme.id,
        allLexemes,
        rng,
        3,
      )
      const bankTokens: TileToken[] = shuffleWithPrng(
        [
          ...correctTokens.map((text, idx) => ({ id: `${id}-c${idx}`, text })),
          ...distractors.map((text, idx) => ({ id: `${id}-d${idx}`, text })),
        ],
        rng,
      )
      return {
        id,
        kind: 'listening',
        variant: 'tile_assembly',
        lexemeId: lexeme.id,
        promptText: chunk.sv,
        targetText: correctTokens.join(' '),
        audioTextSv: chunk.sv,
        audioFile: chunk.audioFile,
        correctTokens,
        bankTokens,
      }
    }
  }

  const distractors = pickSwedishDistractors(lexeme, allLexemes, svLookup, rng)
  const rawOptions: ExerciseChoiceOption[] = [
    {
      id: `${id}-opt-correct`,
      text: lexeme.sv,
      audioTextSv: lexeme.sv,
      audioFile: lexeme.audioFile,
    },
    ...distractors.map((d, idx) => ({
      id: `${id}-opt-d${idx}`,
      text: d.sv,
      audioTextSv: d.sv,
      audioFile: d.audioFile,
    })),
  ]

  return {
    id,
    kind: 'listening',
    variant: 'multiple_choice',
    lexemeId: lexeme.id,
    promptText: lexeme.sv,
    targetText: lexeme.sv,
    audioTextSv: lexeme.sv,
    audioFile: lexeme.audioFile,
    options: shuffleWithPrng(rawOptions, rng),
    correctOptionId: `${id}-opt-correct`,
  }
}

function buildMatchPairsExercise(
  id: string,
  lexemes: readonly Lexeme[],
  rng: () => number,
): MatchPairsExercise {
  const unique: Lexeme[] = []
  const seenSv = new Set<string>()
  const seenEn = new Set<string>()

  for (const lex of lexemes) {
    const svNorm = lex.sv.trim().toLowerCase()
    const enNorm = lex.en.trim().toLowerCase()
    if (seenSv.has(svNorm) || seenEn.has(enNorm)) continue
    seenSv.add(svNorm)
    seenEn.add(enNorm)
    unique.push(lex)
    if (unique.length >= 5) break
  }

  const pairs: MatchPairEntry[] = unique.map((lex, idx) => ({
    pairId: `${id}-pair-${idx}`,
    lexemeId: lex.id,
    sv: lex.sv,
    en: lex.en,
    audioFile: lex.audioFile,
  }))

  const leftItems: MatchLeftItem[] = shuffleWithPrng(
    pairs.map((p, idx) => ({
      id: `${id}-l-${idx}`,
      pairId: p.pairId,
      lexemeId: p.lexemeId,
      text: p.sv,
      audioFile: p.audioFile,
    })),
    rng,
  )

  const rightItems: MatchRightItem[] = shuffleWithPrng(
    pairs.map((p, idx) => ({
      id: `${id}-r-${idx}`,
      pairId: p.pairId,
      lexemeId: p.lexemeId,
      text: p.en,
    })),
    rng,
  )

  return {
    id,
    kind: 'match_pairs',
    lexemeId: pairs[0]?.lexemeId ?? '',
    promptText: 'Match the Swedish and English pairs',
    targetText: pairs.map((p) => `${p.sv} = ${p.en}`).join(', '),
    pairs,
    leftItems,
    rightItems,
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function extractClozeMatch(lexeme: Lexeme): {
  chunk: PhraseChunk
  before: string
  blankWord: string
  after: string
} | null {
  const candidates = [
    lexeme.sv,
    lexeme.sv.replace(/^(en|ett|att)\s+/i, '').trim(),
    ...Object.values(lexeme.inflections ?? {}).filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    ),
  ]
    .map((c) => c.trim())
    .filter((c) => c.length >= 2)

  // Prefer single-word stems or exact forms in chunks
  for (const chunk of lexeme.chunks) {
    for (const candidate of candidates) {
      const re = new RegExp(
        `(^|[^\\p{L}])(${escapeRegExp(candidate)})([^\\p{L}]|$)`,
        'iu',
      )
      const match = re.exec(chunk.sv)
      if (match && typeof match.index === 'number') {
        const prefixLen = match[1].length
        const wordStart = match.index + prefixLen
        const blankWord = match[2]
        const before = chunk.sv.slice(0, wordStart)
        const after = chunk.sv.slice(wordStart + blankWord.length)
        return { chunk, before, blankWord, after }
      }
    }
  }
  return null
}

function buildTypeAnswerExercise(
  id: string,
  lexeme: Lexeme,
  preferCloze: boolean,
): TypeAnswerExercise {
  if (preferCloze) {
    const cloze = extractClozeMatch(lexeme)
    if (cloze) {
      const bareStem = lexeme.sv.replace(/^(en|ett|att)\s+/i, '').trim()
      const accepted = [cloze.blankWord]
      if (
        bareStem &&
        normalizeTypedAnswer(bareStem) !== normalizeTypedAnswer(cloze.blankWord) &&
        normalizeTypedAnswer(cloze.blankWord).startsWith(normalizeTypedAnswer(bareStem))
      ) {
        // Keep exact matched word primary; do not accept mismatched inflection if different
      }
      return {
        id,
        kind: 'type_answer',
        variant: 'cloze_sv',
        lexemeId: lexeme.id,
        promptText: cloze.chunk.en,
        targetText: cloze.blankWord,
        audioTextSv: cloze.chunk.sv,
        audioFile: cloze.chunk.audioFile,
        promptEn: cloze.chunk.en,
        clozeBefore: cloze.before,
        clozeAfter: cloze.after,
        acceptedAnswers: accepted,
        primaryAnswer: cloze.blankWord,
        literalNote: `${lexeme.sv} — ${lexeme.en}`,
      }
    }
  }

  const acceptedAnswers = buildAcceptedAnswers(lexeme)
  return {
    id,
    kind: 'type_answer',
    variant: 'translate_en_to_sv',
    lexemeId: lexeme.id,
    promptText: lexeme.en,
    targetText: lexeme.sv,
    audioTextSv: lexeme.sv,
    audioFile: lexeme.audioFile,
    promptEn: lexeme.en,
    acceptedAnswers,
    primaryAnswer: lexeme.sv,
    literalNote: lexeme.chunks[0] ? `${lexeme.chunks[0].sv} (${lexeme.chunks[0].en})` : undefined,
  }
}

// ---------------------------------------------------------------------------
// Hybrid Review Pool Selection & Pedagogical Session Assembly
// ---------------------------------------------------------------------------

function selectHybridReviewLexemes(
  reviewPoolLexemes: readonly Lexeme[] | undefined,
  targetIds: Set<string>,
  cardMap: Map<string, FSRSCardRecord> | Record<string, FSRSCardRecord>,
  maxCount: number,
): Lexeme[] {
  if (!reviewPoolLexemes || reviewPoolLexemes.length === 0 || maxCount <= 0) {
    return []
  }

  const candidates = reviewPoolLexemes.filter((l) => !targetIds.has(l.id))
  if (candidates.length === 0) return []

  return [...candidates]
    .sort((a, b) => {
      const ca = getCard(cardMap, a.id)
      const cb = getCard(cardMap, b.id)
      const aWeak = (ca?.bucket === 'weak' ? 10 : 0) + (ca?.weakScore ?? 0) * 3 + (ca?.lapses ?? 0) * 2
      const bWeak = (cb?.bucket === 'weak' ? 10 : 0) + (cb?.weakScore ?? 0) * 3 + (cb?.lapses ?? 0) * 2
      if (aWeak !== bWeak) return bWeak - aWeak
      const aReps = ca?.reps ?? 0
      const bReps = cb?.reps ?? 0
      return aReps - bReps
    })
    .slice(0, maxCount)
}

export function generateLessonSession(
  input: GenerateLessonSessionInput,
): ExerciseItem[] {
  const {
    mode,
    targetLexemes,
    allLexemes,
    cardMap,
    reviewPoolLexemes,
    seed = 'svenska-duo-default',
    targetCount,
  } = input

  if (targetLexemes.length === 0) {
    return []
  }

  const rng = createPrng(seed)
  const svLookup = buildLookupBySv(allLexemes)
  const desiredTotal = Math.max(
    6,
    Math.min(12, targetCount ?? (mode === 'lesson' ? 11 : 10)),
  )

  const targetIds = new Set(targetLexemes.map((l) => l.id))
  const hybridReview =
    mode === 'lesson'
      ? selectHybridReviewLexemes(reviewPoolLexemes, targetIds, cardMap, 2)
      : []

  const shuffledTargets = shuffleWithPrng(targetLexemes, rng)
  const activePool = [...shuffledTargets, ...hybridReview]

  const session: ExerciseItem[] = []
  let seq = 0
  const nextId = (prefix: string) => `${prefix}-${seq++}`

  // Phase A: Intro cards for unseen words in 'lesson' mode (up to 3-4)
  const introLexemes: Lexeme[] = []
  if (mode === 'lesson') {
    const unseen = shuffledTargets.filter((l) =>
      isUnseenLexeme(getCard(cardMap, l.id)),
    )
    const maxIntros = Math.min(3, unseen.length)
    for (let i = 0; i < maxIntros; i += 1) {
      const lex = unseen[i]
      introLexemes.push(lex)
      session.push(buildIntroExercise(nextId('intro'), lex, rng))
    }
  }

  // Helper to cycle cleanly through activePool / shuffledTargets
  let cursor = 0
  const pickNextLexeme = (preferPool: Lexeme[] = activePool): Lexeme => {
    const item = preferPool[cursor % preferPool.length]
    cursor += 1
    return item
  }

  const remainingSlots = Math.max(4, desiredTotal - session.length)

  // Determine slot counts for Phases B, C, D
  // Guarantee coverage of all 5 interactive quiz kinds whenever pool allows
  const hasMatchPairs = activePool.length >= 4
  const phaseBAndC: ExerciseItem[] = []
  const phaseD: ExerciseItem[] = []

  // Reserve 2 slots in Phase D for Type Answer (1 translate + 1 cloze)
  const typeCount = Math.min(2, Math.max(1, Math.floor(remainingSlots * 0.25)))
  const nonTypeSlots = remainingSlots - typeCount

  // Build Phase D (placed at the end after recognition & construction)
  const rawPhaseDPool = introLexemes.length > 0 ? introLexemes : shuffledTargets
  const phaseDPool = [
    ...rawPhaseDPool.filter(
      (l) => l.sv.replace(/^(en|ett|att)\s+/i, '').trim().length >= 4,
    ),
    ...rawPhaseDPool.filter(
      (l) => l.sv.replace(/^(en|ett|att)\s+/i, '').trim().length < 4,
    ),
  ]
  for (let i = 0; i < typeCount; i += 1) {
    // Prefer introduced or target lexemes for typing
    const lex = phaseDPool[i % phaseDPool.length]
    phaseD.push(buildTypeAnswerExercise(nextId('type'), lex, i % 2 === 1))
  }

  // Build Phase B (recognition & listening) + Phase C (tile_assembly)
  if (mode === 'weak_drill') {
    // Weak Drill: heavy on tile_assembly, listening, type_answer, match_pairs (no intro)
    const pattern: Array<'tile_assembly' | 'listening' | 'multiple_choice' | 'type_answer'> = [
      'tile_assembly',
      'listening',
      'tile_assembly',
      'listening',
      'multiple_choice',
      'tile_assembly',
      'listening',
      'type_answer',
    ]
    let matchPlaced = false
    for (let i = 0; i < nonTypeSlots; i += 1) {
      if (hasMatchPairs && !matchPlaced && i === 2) {
        const pairCandidates = shuffleWithPrng(activePool, rng)
        phaseBAndC.push(buildMatchPairsExercise(nextId('match'), pairCandidates, rng))
        matchPlaced = true
        continue
      }
      const kind = pattern[i % pattern.length]
      const lex = pickNextLexeme()
      if (kind === 'tile_assembly') {
        phaseBAndC.push(
          buildTileAssemblyExercise(
            nextId('tile'),
            lex,
            i % 2 === 0 ? 'sv_to_en' : 'en_to_sv',
            allLexemes,
            rng,
          ),
        )
      } else if (kind === 'listening') {
        phaseBAndC.push(
          buildListeningExercise(
            nextId('listen'),
            lex,
            i % 3 === 0 ? 'tile_assembly' : 'multiple_choice',
            allLexemes,
            svLookup,
            rng,
          ),
        )
      } else if (kind === 'type_answer') {
        phaseBAndC.push(buildTypeAnswerExercise(nextId('type'), lex, true))
      } else {
        phaseBAndC.push(
          buildMultipleChoiceExercise(
            nextId('mc'),
            lex,
            i % 2 === 0 ? 'sv_to_en' : 'en_to_sv',
            allLexemes,
            svLookup,
            rng,
          ),
        )
      }
    }
  } else {
    // Lesson or Unit Review: structured progression
    // First ensure at least 1 multiple_choice, 1 listening, 1 match_pairs (if >=4), 1 tile_assembly
    const orderedKinds: Array<'multiple_choice' | 'listening' | 'match_pairs' | 'tile_assembly'> = []
    if (nonTypeSlots >= 1) orderedKinds.push('multiple_choice')
    if (nonTypeSlots >= 2) orderedKinds.push('listening')
    if (nonTypeSlots >= 3 && hasMatchPairs) orderedKinds.push('match_pairs')
    if (nonTypeSlots >= 4) orderedKinds.push('tile_assembly')

    const fillerCycle: Array<'multiple_choice' | 'tile_assembly' | 'listening'> = [
      'multiple_choice',
      'tile_assembly',
      'listening',
      'tile_assembly',
    ]
    let fillerIdx = 0
    while (orderedKinds.length < nonTypeSlots) {
      orderedKinds.push(fillerCycle[fillerIdx % fillerCycle.length])
      fillerIdx += 1
    }

    // Prioritize hybridReview lexemes in middle slots so review words always appear
    const reviewQueue = [...hybridReview]
    let mcCount = 0
    let tileCount = 0

    for (let i = 0; i < orderedKinds.length; i += 1) {
      const kind = orderedKinds[i]
      if (kind === 'match_pairs') {
        const pairPool = shuffleWithPrng(activePool, rng)
        phaseBAndC.push(buildMatchPairsExercise(nextId('match'), pairPool, rng))
        continue
      }

      // Introduce introLexemes early in recognition, weave reviewQueue in mid-slots
      let lex: Lexeme
      if (i === 0 && introLexemes.length > 0) {
        lex = introLexemes[0]
      } else if (reviewQueue.length > 0 && i >= 2) {
        lex = reviewQueue.shift() as Lexeme
      } else {
        lex = pickNextLexeme(shuffledTargets)
      }

      if (kind === 'multiple_choice') {
        const dir: ExerciseDirection = mcCount % 2 === 0 ? 'sv_to_en' : 'en_to_sv'
        mcCount += 1
        phaseBAndC.push(
          buildMultipleChoiceExercise(
            nextId('mc'),
            lex,
            dir,
            allLexemes,
            svLookup,
            rng,
          ),
        )
      } else if (kind === 'listening') {
        const variant = i % 2 === 1 ? 'tile_assembly' : 'multiple_choice'
        phaseBAndC.push(
          buildListeningExercise(
            nextId('listen'),
            lex,
            variant,
            allLexemes,
            svLookup,
            rng,
          ),
        )
      } else {
        const dir: ExerciseDirection = tileCount % 2 === 0 ? 'en_to_sv' : 'sv_to_en'
        tileCount += 1
        phaseBAndC.push(
          buildTileAssemblyExercise(nextId('tile'), lex, dir, allLexemes, rng),
        )
      }
    }
  }

  return [...session, ...phaseBAndC, ...phaseD]
}

// ---------------------------------------------------------------------------
// Pure Mistakes-Review Queue & Cross-Unit Path Helpers
// ---------------------------------------------------------------------------

export interface LessonQueueState {
  phase: 'main' | 'mistakes_intro' | 'mistakes_retry' | 'complete'
  mainItems: ExerciseItem[]
  mainIndex: number
  mistakesQueue: ExerciseItem[]
  retryQueue: ExerciseItem[]
  retryIndex: number
  mistakesFixed: number
}

export function createLessonQueueState(mainItems: ExerciseItem[]): LessonQueueState {
  return {
    phase: mainItems.length === 0 ? 'complete' : 'main',
    mainItems,
    mainIndex: 0,
    mistakesQueue: [],
    retryQueue: [],
    retryIndex: 0,
    mistakesFixed: 0,
  }
}

export function recordQueueOutcome(
  state: LessonQueueState,
  item: ExerciseItem,
  correct: boolean,
): { nextState: LessonQueueState; shouldRecordFsrs: boolean } {
  if (state.phase === 'main') {
    const alreadyQueued = state.mistakesQueue.some((m) => m.id === item.id)
    const nextMistakes =
      !correct && !alreadyQueued
        ? [...state.mistakesQueue, item]
        : state.mistakesQueue

    const nextMainIndex = state.mainIndex + 1
    if (nextMainIndex >= state.mainItems.length) {
      return {
        shouldRecordFsrs: item.kind !== 'intro',
        nextState: {
          ...state,
          mainIndex: nextMainIndex,
          mistakesQueue: nextMistakes,
          phase: nextMistakes.length > 0 ? 'mistakes_intro' : 'complete',
        },
      }
    }

    return {
      shouldRecordFsrs: item.kind !== 'intro',
      nextState: {
        ...state,
        mainIndex: nextMainIndex,
        mistakesQueue: nextMistakes,
      },
    }
  }

  if (state.phase === 'mistakes_retry') {
    // Anti-double-penalty: NEVER re-penalize FSRS during mistakes retry
    if (correct) {
      const nextRetryIndex = state.retryIndex + 1
      const done = nextRetryIndex >= state.retryQueue.length
      return {
        shouldRecordFsrs: false,
        nextState: {
          ...state,
          retryIndex: nextRetryIndex,
          mistakesFixed: state.mistakesFixed + 1,
          phase: done ? 'complete' : 'mistakes_retry',
        },
      }
    }

    // Wrong again in retry: push to end of retryQueue and advance
    const nextRetryQueue = [...state.retryQueue, item]
    return {
      shouldRecordFsrs: false,
      nextState: {
        ...state,
        retryQueue: nextRetryQueue,
        retryIndex: state.retryIndex + 1,
      },
    }
  }

  return { shouldRecordFsrs: false, nextState: state }
}

export function startMistakesRetryPass(state: LessonQueueState): LessonQueueState {
  if (state.mistakesQueue.length === 0) {
    return { ...state, phase: 'complete' }
  }
  return {
    ...state,
    phase: 'mistakes_retry',
    retryQueue: [...state.mistakesQueue],
    retryIndex: 0,
  }
}

function getSectionRank(sectionId?: string): number {
  if (!sectionId) return 1
  const match = /^sec(\d+)$/i.exec(sectionId.trim())
  return match ? Number(match[1]) : 99
}

export function buildOrderedPathNodes(
  units: readonly { id: string; sectionId?: string; order: number }[],
  nodes: readonly LessonNodeSpec[],
): LessonNodeSpec[] {
  const sortedUnits = [...units].sort((a, b) => {
    const secDiff = getSectionRank(a.sectionId) - getSectionRank(b.sectionId)
    if (secDiff !== 0) return secDiff
    return a.order - b.order
  })
  const nodesByUnit = new Map<string, LessonNodeSpec[]>()
  for (const node of nodes) {
    const bucket = nodesByUnit.get(node.unitId) ?? []
    bucket.push(node)
    nodesByUnit.set(node.unitId, bucket)
  }

  const ordered: LessonNodeSpec[] = []
  for (const unit of sortedUnits) {
    const unitNodes = nodesByUnit.get(unit.id) ?? []
    unitNodes.sort((a, b) => a.order - b.order)
    ordered.push(...unitNodes)
  }
  return ordered
}

export function findNextNodeToUnlock(
  orderedNodes: readonly LessonNodeSpec[],
  completedNodeId: string,
): LessonNodeSpec | null {
  const idx = orderedNodes.findIndex((n) => n.id === completedNodeId)
  if (idx < 0 || idx + 1 >= orderedNodes.length) {
    return null
  }
  return orderedNodes[idx + 1]
}
