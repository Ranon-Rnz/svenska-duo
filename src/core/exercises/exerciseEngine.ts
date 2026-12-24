import { getTranslation, resolveTranslation } from '../i18n/translation.ts'
import {
  LEVEL_PROFILES,
  isAtMostLevel,
  resolveSessionLevel,
  type ExerciseSlot,
} from './levelProfiles.ts'
import {
  buildArticleExercise,
  buildSoundExercise,
  canBuildArticleExercise,
  type SoundChoiceExercise,
} from './soundExercises.ts'
import type {
  AppLanguage,
  FSRSCardRecord,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
  PathNodeKind,
  PhraseChunk,
  SoundItem,
} from '../types/domain'

export type ExerciseMode = 'lesson' | 'unit_review' | 'weak_drill'
export type LessonStepNumber = 1 | 2 | 3

export type ExerciseKind =
  | 'intro'
  | 'multiple_choice'
  | 'tile_assembly'
  | 'listening'
  | 'match_pairs'
  | 'type_answer'
  | 'sound_choice'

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
  translation: string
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
  /** Language of the non-Swedish side. */
  translationLang: AppLanguage
  promptSubtext?: string
  options: ExerciseChoiceOption[]
  correctOptionId: string
  revealAudioOnConfirm?: boolean
}

export interface TileAssemblyExercise extends BaseExerciseItem {
  kind: 'tile_assembly'
  direction: ExerciseDirection
  /** Language of the non-Swedish side. */
  translationLang: AppLanguage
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
  promptTranslation: string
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
  | SoundChoiceExercise

export interface GenerateLessonSessionInput {
  mode: ExerciseMode
  targetLexemes: Lexeme[]
  allLexemes: Lexeme[]
  cardMap: Map<string, FSRSCardRecord> | Record<string, FSRSCardRecord>
  reviewPoolLexemes?: Lexeme[]
  seed?: string | number
  targetCount?: number
  lessonStep?: LessonStepNumber
  /** Letters and sounds of the node (A0 only). */
  soundItems?: readonly SoundItem[]
  /** Interface language; translations fall back to English when Russian is missing. */
  language?: AppLanguage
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

function pickTranslationDistractors(
  target: Lexeme,
  allLexemes: readonly Lexeme[],
  svLookup: Map<string, Lexeme>,
  rng: () => number,
  language: AppLanguage,
): string[] {
  const chosen: string[] = []
  const correct = resolveTranslation(target, language)
  const seen = new Set<string>([correct.text.trim().toLowerCase()])
  // Options must share one language, otherwise the odd one out gives the answer away.
  const addOption = (lex: Lexeme): void => {
    const option = resolveTranslation(lex, language)
    const norm = option.text.trim().toLowerCase()
    if (option.lang !== correct.lang || seen.has(norm)) return
    seen.add(norm)
    chosen.push(option.text)
  }

  // First try mapping Swedish distractors to their translated equivalents
  for (const svDist of target.distractors) {
    if (chosen.length >= 3) break
    const matched = svLookup.get(svDist.trim().toLowerCase())
    if (matched) {
      addOption(matched)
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
    addOption(candidate)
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
  language: AppLanguage,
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
    targetText: getTranslation(lexeme, language),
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
  language: AppLanguage,
): MultipleChoiceExercise {
  let translation = resolveTranslation(lexeme, language)
  if (direction === 'sv_to_en') {
    let distractors = pickTranslationDistractors(
      lexeme,
      allLexemes,
      svLookup,
      rng,
      translation.lang,
    )
    if (distractors.length < 3 && translation.lang !== 'en') {
      // Not enough Russian options yet: show the whole question in English.
      translation = resolveTranslation(lexeme, 'en')
      distractors = pickTranslationDistractors(lexeme, allLexemes, svLookup, rng, 'en')
    }
    const rawOptions: ExerciseChoiceOption[] = [
      { id: `${id}-opt-correct`, text: translation.text },
      ...distractors.map((text, idx) => ({
        id: `${id}-opt-d${idx}`,
        text,
      })),
    ]
    return {
      id,
      kind: 'multiple_choice',
      direction,
      translationLang: translation.lang,
      lexemeId: lexeme.id,
      promptText: lexeme.sv,
      promptSubtext: lexeme.ipa,
      targetText: translation.text,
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
    translationLang: translation.lang,
    lexemeId: lexeme.id,
    promptText: translation.text,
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
  language: 'sv' | AppLanguage,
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
      const translated = language === 'sv' ? null : resolveTranslation(chunk, language)
      if (translated && translated.lang !== language) continue
      const tokens = tokenizeSentence(translated ? translated.text : chunk.sv)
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

const MAX_RUSSIAN_TARGET_TOKENS = 4

function buildTileAssemblyExercise(
  id: string,
  lexeme: Lexeme,
  requestedDirection: ExerciseDirection,
  allLexemes: readonly Lexeme[],
  rng: () => number,
  language: AppLanguage,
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

  const translation = resolveTranslation(chunk, language)
  // Russian word order is free while grading is strict, so only short Russian phrases are
  // assembled from tiles; longer ones flip to the Swedish side.
  const direction: ExerciseDirection =
    requestedDirection === 'sv_to_en' &&
    translation.lang === 'ru' &&
    tokenizeSentence(translation.text).length > MAX_RUSSIAN_TARGET_TOKENS
      ? 'en_to_sv'
      : requestedDirection

  const sourceSentence = direction === 'sv_to_en' ? chunk.sv : translation.text
  const targetSentence = direction === 'sv_to_en' ? translation.text : chunk.sv
  const targetLanguage = direction === 'sv_to_en' ? translation.lang : 'sv'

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
    translationLang: translation.lang,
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
  language: AppLanguage,
): MatchPairsExercise {
  const unique: Lexeme[] = []
  const seenSv = new Set<string>()
  const seenEn = new Set<string>()

  for (const lex of lexemes) {
    const svNorm = lex.sv.trim().toLowerCase()
    const enNorm = getTranslation(lex, language).trim().toLowerCase()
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
    translation: getTranslation(lex, language),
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
      text: p.translation,
    })),
    rng,
  )

  return {
    id,
    kind: 'match_pairs',
    lexemeId: pairs[0]?.lexemeId ?? '',
    promptText: pairs.map((p) => p.sv).join(', '),
    targetText: pairs.map((p) => `${p.sv} = ${p.translation}`).join(', '),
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
  language: AppLanguage,
): TypeAnswerExercise {
  if (preferCloze) {
    const cloze = extractClozeMatch(lexeme)
    if (cloze) {
      const phraseTranslation = getTranslation(cloze.chunk, language)
      return {
        id,
        kind: 'type_answer',
        variant: 'cloze_sv',
        lexemeId: lexeme.id,
        promptText: phraseTranslation,
        targetText: cloze.blankWord,
        audioTextSv: cloze.chunk.sv,
        audioFile: cloze.chunk.audioFile,
        promptTranslation: phraseTranslation,
        clozeBefore: cloze.before,
        clozeAfter: cloze.after,
        acceptedAnswers: [cloze.blankWord],
        primaryAnswer: cloze.blankWord,
        literalNote: `${lexeme.sv} — ${getTranslation(lexeme, language)}`,
      }
    }
  }

  const acceptedAnswers = buildAcceptedAnswers(lexeme)
  const translation = getTranslation(lexeme, language)
  const example = lexeme.chunks[0]
  return {
    id,
    kind: 'type_answer',
    variant: 'translate_en_to_sv',
    lexemeId: lexeme.id,
    promptText: translation,
    targetText: lexeme.sv,
    audioTextSv: lexeme.sv,
    audioFile: lexeme.audioFile,
    promptTranslation: translation,
    acceptedAnswers,
    primaryAnswer: lexeme.sv,
    literalNote: example
      ? `${example.sv} (${getTranslation(example, language)})`
      : undefined,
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

const TYPING_SLOTS: ReadonlySet<ExerciseSlot> = new Set(['type_word', 'type_cloze'])

/** Stretches or trims a profile to the session length, keeping typing at the end. */
function fitSlots(slots: readonly ExerciseSlot[], count: number): ExerciseSlot[] {
  const typing = slots.filter((slot) => TYPING_SLOTS.has(slot))
  const body = slots.filter((slot) => !TYPING_SLOTS.has(slot))
  const extras = body.filter((slot) => slot !== 'match')
  let extraIdx = 0
  while (extras.length > 0 && body.length + typing.length < count) {
    body.push(extras[extraIdx % extras.length])
    extraIdx += 1
  }
  while (body.length > 1 && body.length + typing.length > count) body.pop()
  return [...body, ...typing]
}

/** Alternates letters, sounds and vowel length so no kind crowds out the others. */
function orderSoundItems(items: readonly SoundItem[], rng: () => number): SoundItem[] {
  const groups = (['sound', 'length', 'letter'] as const)
    .map((kind) => shuffleWithPrng(items.filter((item) => item.kind === kind), rng))
    .filter((group) => group.length > 0)
  const ordered: SoundItem[] = []
  for (let i = 0; ordered.length < items.length; i += 1) {
    for (const group of groups) {
      if (i < group.length) ordered.push(group[i])
    }
  }
  return ordered
}

interface ProfileSessionContext {
  slots: readonly ExerciseSlot[]
  lessonStep: LessonStepNumber
  targets: readonly Lexeme[]
  introLexemes: readonly Lexeme[]
  reviewLexemes: readonly Lexeme[]
  soundItems: readonly SoundItem[]
  distractorPool: readonly Lexeme[]
  svLookup: Map<string, Lexeme>
  language: AppLanguage
  rng: () => number
  nextId: (prefix: string) => string
}

function buildProfileExercises(ctx: ProfileSessionContext): ExerciseItem[] {
  const { targets, distractorPool, svLookup, language, rng, nextId } = ctx
  const activePool = [...targets, ...ctx.reviewLexemes]
  const reviewQueue = [...ctx.reviewLexemes]
  const sounds = orderSoundItems(ctx.soundItems, rng)
  const articleWords = targets.filter(canBuildArticleExercise)
  const typingWords = [...(ctx.introLexemes.length > 0 ? ctx.introLexemes : targets)].sort(
    (a, b) => Number(isShortWord(a)) - Number(isShortWord(b)),
  )
  const shuffle = <T>(list: readonly T[]): T[] => shuffleWithPrng(list, rng)

  let targetCursor = 0
  let soundCursor = 0
  let articleCursor = 0
  let typingCursor = 0

  return ctx.slots.map((requested, index) => {
    let slot = requested
    if (slot === 'sound' && sounds.length === 0) slot = 'listen_word'
    if (slot === 'article' && articleWords.length === 0) slot = 'choose_swedish'
    if (slot === 'match' && activePool.length < 4) slot = 'choose_translation'

    if (slot === 'sound') {
      const item = sounds[soundCursor % sounds.length]
      const variant = soundCursor + ctx.lessonStep + Math.floor(soundCursor / sounds.length)
      soundCursor += 1
      return buildSoundExercise(nextId('sound'), item, variant, shuffle)
    }
    if (slot === 'article') {
      const word = articleWords[articleCursor % articleWords.length]
      articleCursor += 1
      return buildArticleExercise(nextId('article'), word)
    }
    if (slot === 'match') {
      return buildMatchPairsExercise(nextId('match'), shuffle(activePool), rng, language)
    }
    if (TYPING_SLOTS.has(slot)) {
      const word = typingWords[typingCursor % typingWords.length]
      typingCursor += 1
      return buildTypeAnswerExercise(nextId('type'), word, slot === 'type_cloze', language)
    }

    let lex: Lexeme
    if (index === 0 && ctx.introLexemes.length > 0) {
      lex = ctx.introLexemes[0]
    } else if (reviewQueue.length > 0 && index >= (ctx.lessonStep === 3 ? 1 : 2)) {
      lex = reviewQueue.shift() as Lexeme
    } else {
      lex = targets[targetCursor % targets.length]
      targetCursor += 1
    }

    switch (slot) {
      case 'listen_word':
      case 'listen_tiles':
        return buildListeningExercise(
          nextId('listen'),
          lex,
          slot === 'listen_tiles' ? 'tile_assembly' : 'multiple_choice',
          distractorPool,
          svLookup,
          rng,
        )
      case 'tiles_swedish':
      case 'tiles_translation':
        return buildTileAssemblyExercise(
          nextId('tile'),
          lex,
          slot === 'tiles_swedish' ? 'en_to_sv' : 'sv_to_en',
          distractorPool,
          rng,
          language,
        )
      default:
        return buildMultipleChoiceExercise(
          nextId('mc'),
          lex,
          slot === 'choose_swedish' ? 'en_to_sv' : 'sv_to_en',
          distractorPool,
          svLookup,
          rng,
          language,
        )
    }
  })
}

function isShortWord(lexeme: Lexeme): boolean {
  return lexeme.sv.replace(/^(en|ett|att)\s+/i, '').trim().length < 4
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
    lessonStep = 1,
    soundItems = [],
    language = 'en',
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
      ? selectHybridReviewLexemes(
          reviewPoolLexemes,
          targetIds,
          cardMap,
          lessonStep === 3 ? 3 : 2,
        )
      : []

  const shuffledTargets = shuffleWithPrng(targetLexemes, rng)
  const activePool = [...shuffledTargets, ...hybridReview]

  const session: ExerciseItem[] = []
  let seq = 0
  const nextId = (prefix: string) => `${prefix}-${seq++}`

  // Phase A: Intro cards only in Step 1 of 'lesson' mode (Steps 2 & 3 skip intros)
  const introLexemes: Lexeme[] = []
  if (mode === 'lesson' && lessonStep === 1) {
    const unseen = shuffledTargets.filter((l) =>
      isUnseenLexeme(getCard(cardMap, l.id)),
    )
    const maxIntros = Math.min(3, unseen.length)
    for (let i = 0; i < maxIntros; i += 1) {
      const lex = unseen[i]
      introLexemes.push(lex)
      session.push(buildIntroExercise(nextId('intro'), lex, rng, language))
    }
  }

  const level = resolveSessionLevel(targetLexemes.map((l) => l.cefr))
  const profile = LEVEL_PROFILES[level]
  if (profile && mode !== 'weak_drill') {
    // Words above the learner's level would make a wrong option easy to spot.
    const levelPool = allLexemes.filter((l) => isAtMostLevel(l.cefr, level))
    return [
      ...session,
      ...buildProfileExercises({
        slots: fitSlots(
          mode === 'lesson' ? profile.lesson[lessonStep - 1] : profile.review,
          desiredTotal - session.length,
        ),
        lessonStep,
        targets: shuffledTargets,
        introLexemes,
        reviewLexemes: hybridReview,
        soundItems,
        distractorPool: levelPool,
        svLookup,
        language,
        rng,
        nextId,
      }),
    ]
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

  // Step 3 prioritizes typed active recall (up to 3 slots); Steps 1 & 2 reserve 2 slots
  const desiredTypeSlots = mode === 'lesson' && lessonStep === 3 ? 3 : 2
  const typeCount = Math.min(
    desiredTypeSlots,
    Math.max(1, Math.floor(remainingSlots * (lessonStep === 3 ? 0.34 : 0.25))),
  )
  const nonTypeSlots = remainingSlots - typeCount

  // Build Phase D (placed at the end after recognition & construction)
  const rawPhaseDPool =
    introLexemes.length > 0
      ? introLexemes
      : lessonStep === 3 && hybridReview.length > 0
        ? [...shuffledTargets, hybridReview[0]]
        : shuffledTargets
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
    phaseD.push(buildTypeAnswerExercise(nextId('type'), lex, i % 2 === 1, language))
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
        phaseBAndC.push(buildMatchPairsExercise(nextId('match'), pairCandidates, rng, language))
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
            language,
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
        phaseBAndC.push(buildTypeAnswerExercise(nextId('type'), lex, true, language))
      } else {
        phaseBAndC.push(
          buildMultipleChoiceExercise(
            nextId('mc'),
            lex,
            i % 2 === 0 ? 'sv_to_en' : 'en_to_sv',
            allLexemes,
            svLookup,
            rng,
            language,
          ),
        )
      }
    }
  } else {
    // Lesson or Unit Review: structured progression tailored by lessonStep (1 / 2 / 3)
    const orderedKinds: Array<'multiple_choice' | 'listening' | 'match_pairs' | 'tile_assembly'> = []
    if (mode === 'lesson' && lessonStep === 2) {
      if (nonTypeSlots >= 1) orderedKinds.push('listening')
      if (nonTypeSlots >= 2) orderedKinds.push('tile_assembly')
      if (nonTypeSlots >= 3 && hasMatchPairs) orderedKinds.push('match_pairs')
      if (nonTypeSlots >= 4) orderedKinds.push('listening')
    } else if (mode === 'lesson' && lessonStep === 3) {
      if (nonTypeSlots >= 1) orderedKinds.push('tile_assembly')
      if (nonTypeSlots >= 2) orderedKinds.push('listening')
      if (nonTypeSlots >= 3) orderedKinds.push('tile_assembly')
      if (nonTypeSlots >= 4) orderedKinds.push('multiple_choice')
    } else {
      if (nonTypeSlots >= 1) orderedKinds.push('multiple_choice')
      if (nonTypeSlots >= 2) orderedKinds.push('listening')
      if (nonTypeSlots >= 3 && hasMatchPairs) orderedKinds.push('match_pairs')
      if (nonTypeSlots >= 4) orderedKinds.push('tile_assembly')
    }

    const fillerCycle: Array<'multiple_choice' | 'tile_assembly' | 'listening'> =
      mode === 'lesson' && lessonStep === 2
        ? ['listening', 'tile_assembly', 'multiple_choice', 'tile_assembly']
        : mode === 'lesson' && lessonStep === 3
          ? ['tile_assembly', 'listening', 'tile_assembly', 'multiple_choice']
          : ['multiple_choice', 'tile_assembly', 'listening', 'tile_assembly']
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
        phaseBAndC.push(buildMatchPairsExercise(nextId('match'), pairPool, rng, language))
        continue
      }

      // Introduce introLexemes early in recognition, weave reviewQueue in mid-slots
      let lex: Lexeme
      if (i === 0 && introLexemes.length > 0) {
        lex = introLexemes[0]
      } else if (reviewQueue.length > 0 && i >= (lessonStep === 3 ? 1 : 2)) {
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
            language,
          ),
        )
      } else if (kind === 'listening') {
        const variant =
          lessonStep === 2
            ? i % 2 === 0
              ? 'tile_assembly'
              : 'multiple_choice'
            : i % 2 === 1
              ? 'tile_assembly'
              : 'multiple_choice'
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
        const dir: ExerciseDirection =
          lessonStep === 3
            ? 'en_to_sv'
            : tileCount % 2 === 0
              ? 'en_to_sv'
              : 'sv_to_en'
        tileCount += 1
        phaseBAndC.push(
          buildTileAssemblyExercise(
            nextId('tile'),
            lex,
            dir,
            allLexemes,
            rng,
            language,
          ),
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

export function getNodeTotalSteps(kind: PathNodeKind): number {
  return kind === 'lesson' ? 3 : 1
}

export function resolveNodeStepsCompleted(
  progress:
    | Pick<LessonProgress, 'status' | 'stepsCompleted' | 'completedCount' | 'totalSteps'>
    | undefined,
  kind: PathNodeKind,
): number {
  const total = getNodeTotalSteps(kind)
  if (!progress) return 0
  if (progress.status === 'completed') return total
  if (typeof progress.stepsCompleted === 'number' && Number.isFinite(progress.stepsCompleted)) {
    return Math.max(0, Math.min(total - 1, Math.floor(progress.stepsCompleted)))
  }
  if (
    progress.totalSteps === total &&
    Number.isFinite(progress.completedCount) &&
    progress.completedCount > 0
  ) {
    return Math.max(0, Math.min(total - 1, Math.floor(progress.completedCount)))
  }
  return 0
}

export function getNextLessonStep(
  progress:
    | Pick<LessonProgress, 'status' | 'stepsCompleted' | 'completedCount' | 'totalSteps'>
    | undefined,
  kind: PathNodeKind,
): LessonStepNumber {
  const total = getNodeTotalSteps(kind)
  if (total <= 1) return 1
  const done = resolveNodeStepsCompleted(progress, kind)
  if (!progress || progress.status === 'completed') return 1
  const next = done + 1
  if (next >= 3) return 3
  if (next === 2) return 2
  return 1
}

export interface ReconcileProgressResult {
  deleteIds: string[]
  upsertRows: LessonProgress[]
}

const LEGACY_NODE_ID_MAP: Record<string, string> = {
  'node-1': 'sec1-unit1-node1',
  'node-2': 'sec1-unit1-node2',
  'node-3': 'sec1-unit1-node3',
  'node-4': 'sec1-unit1-node4',
  'node-5': 'sec1-unit1-node5',
  'node-6': 'sec1-unit1-node6',
}

export function reconcileLessonProgress(
  existingRows: readonly LessonProgress[],
  units: readonly { id: string; sectionId?: string; order: number }[],
  nodes: readonly LessonNodeSpec[],
): ReconcileProgressResult {
  const progressByNode = new Map<string, LessonProgress>(
    existingRows.map((row) => [row.nodeId, row]),
  )
  const upsertByNode = new Map<string, LessonProgress>()
  const deleteIds: string[] = []

  // 1. Migrate legacy Phase 0 node-1..node-6 rows
  for (const row of existingRows) {
    const mappedId = LEGACY_NODE_ID_MAP[row.nodeId]
    if (!mappedId) continue
    deleteIds.push(row.nodeId)
    if (!progressByNode.has(mappedId)) {
      const migrated: LessonProgress = { ...row, nodeId: mappedId }
      progressByNode.set(mappedId, migrated)
      upsertByNode.set(mappedId, migrated)
    }
  }

  // 2. Normalize totalSteps / stepsCompleted / completedCount
  const nodeSpecById = new Map(nodes.map((n) => [n.id, n]))
  for (const [nodeId, row] of progressByNode.entries()) {
    const spec = nodeSpecById.get(nodeId)
    if (!spec) continue
    const targetTotal = getNodeTotalSteps(spec.kind)
    const expectedSteps = resolveNodeStepsCompleted(row, spec.kind)
    if (
      row.totalSteps !== targetTotal ||
      row.stepsCompleted !== expectedSteps ||
      row.completedCount !== expectedSteps
    ) {
      const upgraded: LessonProgress = {
        ...row,
        totalSteps: targetTotal,
        stepsCompleted: expectedSteps,
        completedCount: expectedSteps,
      }
      progressByNode.set(nodeId, upgraded)
      upsertByNode.set(nodeId, upgraded)
    }
  }

  // 3. Reconcile missing nodes and cross-unit unlock transitions per section
  const unitSectionById = new Map(
    units.map((u) => [u.id, u.sectionId || 'sec1']),
  )
  const orderedNodes = buildOrderedPathNodes(units, nodes)
  const nodesBySection = new Map<string, LessonNodeSpec[]>()
  for (const node of orderedNodes) {
    const secId = unitSectionById.get(node.unitId) ?? 'sec1'
    const bucket = nodesBySection.get(secId) ?? []
    bucket.push(node)
    nodesBySection.set(secId, bucket)
  }

  const sec1Nodes = nodesBySection.get('sec1') ?? []
  const sec1FinalNode =
    sec1Nodes.length > 0 ? sec1Nodes[sec1Nodes.length - 1] : undefined
  const sec1Completed = sec1FinalNode
    ? progressByNode.get(sec1FinalNode.id)?.status === 'completed'
    : progressByNode.get('sec1-unit13-node7')?.status === 'completed'

  for (const [secId, sectionNodes] of nodesBySection.entries()) {
    let hasAnyActiveOrCompleted = sectionNodes.some((n) => {
      const row = progressByNode.get(n.id)
      return row?.status === 'active' || row?.status === 'completed'
    })

    for (let i = 0; i < sectionNodes.length; i += 1) {
      const node = sectionNodes[i]
      const existing = progressByNode.get(node.id)
      const prevRow = i > 0 ? progressByNode.get(sectionNodes[i - 1].id) : undefined
      const prevCompleted = prevRow?.status === 'completed'
      const hasLaterActiveOrCompleted = sectionNodes.slice(i + 1).some((n) => {
        const r = progressByNode.get(n.id)
        return r?.status === 'active' || r?.status === 'completed'
      })
      const canActivateFirst = secId === 'sec2' ? sec1Completed : true

      if (!existing) {
        const shouldActivate =
          (i === 0 && canActivateFirst && !hasAnyActiveOrCompleted) ||
          (prevCompleted && !hasLaterActiveOrCompleted)
        if (shouldActivate) {
          hasAnyActiveOrCompleted = true
        }
        const created: LessonProgress = {
          nodeId: node.id,
          unitId: node.unitId,
          status: shouldActivate ? 'active' : 'locked',
          completedCount: 0,
          totalSteps: getNodeTotalSteps(node.kind),
          stepsCompleted: 0,
        }
        progressByNode.set(node.id, created)
        upsertByNode.set(node.id, created)
      } else if (
        existing.status === 'locked' &&
        ((i === 0 &&
          secId === 'sec2' &&
          sec1Completed &&
          !hasAnyActiveOrCompleted &&
          !hasLaterActiveOrCompleted) ||
          (prevCompleted && !hasLaterActiveOrCompleted))
      ) {
        hasAnyActiveOrCompleted = true
        const unlocked: LessonProgress = {
          ...existing,
          status: 'active',
        }
        progressByNode.set(node.id, unlocked)
        upsertByNode.set(node.id, unlocked)
      }
    }
  }

  return {
    deleteIds,
    upsertRows: [...upsertByNode.values()],
  }
}
