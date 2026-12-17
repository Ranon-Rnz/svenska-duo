import type { MinimalPair } from '../types/domain'

export interface MinimalPairQuestion {
  id: string
  pair: MinimalPair
  targetSide: 'A' | 'B'
  targetWord: string
  targetAudio: string
}

export interface MinimalPairStatEntry {
  attempts: number
  correct: number
  lastPracticedAt: string
}

export type MinimalPairStatsMap = Record<string, MinimalPairStatEntry>

export interface MinimalPairSummary {
  totalAttempts: number
  totalCorrect: number
  accuracyPercent: number | null
  practicedPairsCount: number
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

export function generateMinimalPairRound(
  pairs: readonly MinimalPair[],
  count: number = 10,
  seed: string = String(Date.now()),
  statsMap: MinimalPairStatsMap = {},
): MinimalPairQuestion[] {
  if (pairs.length === 0 || count <= 0) return []

  const rng = createPrng(seed)

  // Prioritize pairs with lower accuracy or fewer attempts while preserving variety
  const scored = [...pairs].map((pair) => {
    const stat = statsMap[pair.id]
    const acc =
      stat && stat.attempts > 0 ? stat.correct / stat.attempts : 0.5
    const jitter = rng() * 0.4
    return { pair, priority: acc + jitter }
  })
  scored.sort((a, b) => a.priority - b.priority)

  const questions: MinimalPairQuestion[] = []
  for (let i = 0; i < count; i += 1) {
    const chosen = scored[i % scored.length].pair
    const targetSide: 'A' | 'B' = rng() < 0.5 ? 'A' : 'B'
    questions.push({
      id: `mpq-${i}-${chosen.id}-${targetSide}`,
      pair: chosen,
      targetSide,
      targetWord: targetSide === 'A' ? chosen.wordA : chosen.wordB,
      targetAudio: targetSide === 'A' ? chosen.audioA : chosen.audioB,
    })
  }

  // Shuffle final round order deterministically
  for (let i = questions.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = questions[i]
    questions[i] = questions[j]
    questions[j] = tmp
  }

  return questions
}

export function mergeMinimalPairOutcomes(
  existing: MinimalPairStatsMap,
  outcomes: ReadonlyArray<{ pairId: string; correct: boolean }>,
  nowIso: string = new Date().toISOString(),
): MinimalPairStatsMap {
  const next: MinimalPairStatsMap = { ...existing }
  for (const outcome of outcomes) {
    const prev = next[outcome.pairId] ?? {
      attempts: 0,
      correct: 0,
      lastPracticedAt: nowIso,
    }
    next[outcome.pairId] = {
      attempts: prev.attempts + 1,
      correct: prev.correct + (outcome.correct ? 1 : 0),
      lastPracticedAt: nowIso,
    }
  }
  return next
}

export function summarizeMinimalPairStats(
  statsMap: MinimalPairStatsMap,
): MinimalPairSummary {
  let totalAttempts = 0
  let totalCorrect = 0
  let practicedPairsCount = 0

  for (const entry of Object.values(statsMap)) {
    if (!entry || entry.attempts <= 0) continue
    practicedPairsCount += 1
    totalAttempts += entry.attempts
    totalCorrect += entry.correct
  }

  return {
    totalAttempts,
    totalCorrect,
    accuracyPercent:
      totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null,
    practicedPairsCount,
  }
}
