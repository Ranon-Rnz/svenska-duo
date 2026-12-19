import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  buildEnEttNounPool,
  computeEnEttRoundXp,
  generateEnEttQueue,
  stripSwedishArticle,
} from '../src/core/enEtt/enEttEngine.ts'
import { createNewFsrsCard } from '../src/core/fsrs/fsrsEngine.ts'
import type {
  CurriculumBundle,
  FSRSCardRecord,
  Lexeme,
} from '../src/core/types/domain.ts'
import {
  computeV2RoundXp,
  generateV2Session,
  gradeV2Assembly,
  normalizeV2Token,
  type V2DrillItem,
} from '../src/core/v2/v2Engine.ts'
import { isValidSupabaseConfig } from '../src/data/sync/supabaseClient.ts'
import { mergeSyncSnapshots, type SyncSnapshot } from '../src/data/sync/syncMerge.ts'

const REPO_ROOT = process.cwd()
const A0_BUNDLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/section-a0-alphabet.json'), 'utf-8'),
) as CurriculumBundle
const A1_BUNDLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/section-a1-starter.json'), 'utf-8'),
) as CurriculumBundle
const A1_EXPANSION_BUNDLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/section-a1-expansion.json'), 'utf-8'),
) as CurriculumBundle
const A2_CORE_BUNDLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/section-a2-core.json'), 'utf-8'),
) as CurriculumBundle
const V2_DRILLS = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/v2-drills.json'), 'utf-8'),
) as V2DrillItem[]
const WORD_AUDIO_MAP = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/word-audio-map.json'), 'utf-8'),
) as Record<string, string>

const ALL_LEXEMES: Lexeme[] = [...A1_BUNDLE.lexemes, ...A0_BUNDLE.lexemes]
const EXPANDED_LEXEMES: Lexeme[] = [
  ...ALL_LEXEMES,
  ...A1_EXPANSION_BUNDLE.lexemes,
  ...A2_CORE_BUNDLE.lexemes,
]
const EXPANDED_MINIMAL_PAIRS = [
  ...A0_BUNDLE.minimalPairs,
  ...A1_BUNDLE.minimalPairs,
  ...A1_EXPANSION_BUNDLE.minimalPairs,
  ...A2_CORE_BUNDLE.minimalPairs,
]

function flattenKeys(
  obj: Record<string, unknown>,
  prefix: string = '',
): Map<string, string> {
  const out = new Map<string, string>()
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [ck, cv] of flattenKeys(v as Record<string, unknown>, fullKey)) {
        out.set(ck, cv)
      }
    } else {
      out.set(fullKey, String(v ?? ''))
    }
  }
  return out
}

test('mergeSyncSnapshots resolves offline Android + desktop conflicts safely and idempotently', async () => {
  const now = new Date('2026-12-17T18:00:00.000Z')
  const cardHejDesktop = await createNewFsrsCard('sv-hej', now)
  cardHejDesktop.reps = 2
  cardHejDesktop.state = 2
  cardHejDesktop.stability = 4.5
  cardHejDesktop.lastReview = '2026-12-17T10:00:00.000Z'

  const cardHejAndroid: FSRSCardRecord = {
    ...cardHejDesktop,
    reps: 3,
    lapses: 1,
    weakScore: 2,
    stability: 1.8,
    state: 3,
    lastReview: '2026-12-17T16:30:00.000Z',
  }

  const cardTackTieA = await createNewFsrsCard('sv-tack', now)
  cardTackTieA.reps = 1
  cardTackTieA.lastReview = '2026-12-17T12:00:00.000Z'

  const cardTackTieB: FSRSCardRecord = {
    ...cardTackTieA,
    reps: 4,
    stability: 16,
    state: 2,
  }

  const androidSnap: SyncSnapshot = {
    version: 2,
    exportedAt: '2026-12-17T17:00:00.000Z',
    lexemes: [],
    fsrsCards: [cardHejAndroid, cardTackTieA],
    reviewLogs: [
      {
        cardId: cardHejAndroid.id,
        lexemeId: 'sv-hej',
        rating: 1,
        state: 3,
        due: '2026-12-17T16:35:00.000Z',
        stability: 1.8,
        difficulty: 5,
        reviewedAt: '2026-12-17T16:30:00.000Z',
      },
    ],
    lessonProgress: [
      {
        nodeId: 'sec1-unit1-node1',
        unitId: 'sec1-unit1',
        status: 'completed',
        completedCount: 3,
        totalSteps: 3,
        stepsCompleted: 3,
        lastCompletedAt: '2026-12-17T16:00:00.000Z',
      },
      {
        nodeId: 'sec1-unit1-node2',
        unitId: 'sec1-unit1',
        status: 'active',
        completedCount: 2,
        totalSteps: 3,
        stepsCompleted: 2,
      },
    ],
    userStats: {
      id: 'local-user',
      currentCefr: 'A1',
      streakDays: 2,
      dailyXp: 35,
      dailyGoalXp: 50,
      totalXp: 35,
      wordsLearned: 2,
      wordsMastered: 0,
      lastActiveDate: '2026-12-17',
      heatmap: [{ date: '2026-12-17', xp: 35, level: 3 }],
    },
    dailyQuests: {
      '2026-12-17': {
        dateKey: '2026-12-17',
        lessonStepsToday: 2,
        flashcardsToday: 3,
        minimalPairsRoundsToday: 0,
        reviewItemsToday: 4,
      },
    },
    enEttStats: {
      totalRounds: 2,
      bestScore: 14,
      bestAccuracy: 88,
      totalCorrect: 25,
      totalAttempts: 30,
      lastPracticedAt: '2026-12-17T16:40:00.000Z',
    },
  }

  const desktopSnap: SyncSnapshot = {
    version: 2,
    exportedAt: '2026-12-17T15:00:00.000Z',
    lexemes: [],
    fsrsCards: [cardHejDesktop, cardTackTieB],
    reviewLogs: [
      {
        cardId: cardHejDesktop.id,
        lexemeId: 'sv-hej',
        rating: 3,
        state: 2,
        due: '2026-12-21T10:00:00.000Z',
        stability: 4.5,
        difficulty: 5,
        reviewedAt: '2026-12-16T10:00:00.000Z',
      },
    ],
    lessonProgress: [
      {
        nodeId: 'sec1-unit1-node1',
        unitId: 'sec1-unit1',
        status: 'active',
        completedCount: 1,
        totalSteps: 3,
        stepsCompleted: 1,
      },
      {
        nodeId: 'sec1-unit1-node2',
        unitId: 'sec1-unit1',
        status: 'locked',
        completedCount: 0,
        totalSteps: 3,
        stepsCompleted: 0,
      },
    ],
    userStats: {
      id: 'local-user',
      currentCefr: 'A1',
      streakDays: 1,
      dailyXp: 20,
      dailyGoalXp: 30,
      totalXp: 20,
      wordsLearned: 2,
      wordsMastered: 1,
      lastActiveDate: '2026-12-16',
      heatmap: [{ date: '2026-12-16', xp: 20, level: 2 }],
    },
    dailyQuests: {
      '2026-12-17': {
        dateKey: '2026-12-17',
        lessonStepsToday: 1,
        flashcardsToday: 8,
        minimalPairsRoundsToday: 1,
        reviewItemsToday: 2,
      },
    },
    enEttStats: {
      totalRounds: 1,
      bestScore: 18,
      bestAccuracy: 95,
      totalCorrect: 18,
      totalAttempts: 19,
      lastPracticedAt: '2026-12-16T14:00:00.000Z',
    },
  }

  const merged = mergeSyncSnapshots(desktopSnap, androidSnap, now)

  // Node progress keeps completed & higher stepsCompleted
  const node1 = merged.lessonProgress.find((p) => p.nodeId === 'sec1-unit1-node1')
  const node2 = merged.lessonProgress.find((p) => p.nodeId === 'sec1-unit1-node2')
  assert.equal(node1?.status, 'completed')
  assert.equal(node1?.stepsCompleted, 3)
  assert.equal(node2?.status, 'active')
  assert.equal(node2?.stepsCompleted, 2)

  // FSRS cards merge by latest lastReview, tie-break by higher reps
  const hej = merged.fsrsCards.find((c) => c.lexemeId === 'sv-hej')
  const tack = merged.fsrsCards.find((c) => c.lexemeId === 'sv-tack')
  assert.equal(hej?.reps, 3)
  assert.equal(hej?.bucket, 'weak')
  assert.equal(tack?.reps, 4)
  assert.equal(tack?.bucket, 'mastered')

  // Heatmap merges per date and totalXp captures both days (20 + 35 = 55)
  assert.equal(merged.userStats?.totalXp, 55)
  assert.equal(merged.userStats?.dailyXp, 35)
  assert.equal(merged.userStats?.streakDays, 2)
  assert.equal(merged.userStats?.wordsLearned, 2)
  assert.equal(merged.userStats?.wordsMastered, 1)

  // Quests merge by max per activity
  assert.equal(merged.dailyQuests?.['2026-12-17'].flashcardsToday, 8)
  assert.equal(merged.dailyQuests?.['2026-12-17'].lessonStepsToday, 2)
  assert.equal(merged.dailyQuests?.['2026-12-17'].minimalPairsRoundsToday, 1)
  assert.equal(merged.dailyQuests?.['2026-12-17'].reviewItemsToday, 4)

  // En/Ett stats keep max bestScore/bestAccuracy and higher totalRounds
  assert.equal(merged.enEttStats?.totalRounds, 2)
  assert.equal(merged.enEttStats?.bestScore, 18)
  assert.equal(merged.enEttStats?.bestAccuracy, 95)

  // Idempotency: merge(merged, merged) equals merged
  const idempotent = mergeSyncSnapshots(merged, merged, now)
  assert.deepEqual(idempotent, merged)
})

test('En / Ett Sprint noun pool, article stripping, queue variety, and XP scoring', async () => {
  assert.equal(stripSwedishArticle('en bok'), 'bok')
  assert.equal(stripSwedishArticle('ett hus'), 'hus')
  assert.equal(stripSwedishArticle('vatten'), 'vatten')

  // Fallback to full 65 A0+A1 gender nouns when unlocked < 8
  const fallbackPool = buildEnEttNounPool(
    ALL_LEXEMES,
    [],
    new Set(['sec1-unit3']),
    false,
  )
  assert.equal(fallbackPool.length, 65)

  // Prefer unlocked unit nouns when >= 8 are available
  const unit2Pool = buildEnEttNounPool(
    ALL_LEXEMES,
    [],
    new Set(['sec1-unit2']),
    false,
  )
  assert.ok(unit2Pool.length >= 8 && unit2Pool.length < 65)
  assert.ok(unit2Pool.every((l) => l.unitId === 'sec1-unit2'))

  // Explore mode unlocks full 65 noun pool
  const explorePool = buildEnEttNounPool(
    ALL_LEXEMES,
    [],
    new Set(['sec1-unit2']),
    true,
  )
  assert.equal(explorePool.length, 65)

  const queue = generateEnEttQueue(fallbackPool, 60, 'enett-seed-1')
  assert.equal(queue.length, 60)
  for (let i = 1; i < queue.length; i += 1) {
    assert.notEqual(
      queue[i].lexeme.id,
      queue[i - 1].lexeme.id,
      'Same noun should never repeat consecutively',
    )
    assert.equal(
      /^(en|ett)\s+/i.test(queue[i].promptWord),
      false,
      `Prompt must not reveal article: ${queue[i].promptWord}`,
    )
  }

  assert.equal(computeEnEttRoundXp(0, 0), 0)
  assert.equal(computeEnEttRoundXp(10, 10), 25)
})

test('V2 Word-Order Trainer validates 76 drills, offline MP3 assets, and inversion mistakes', () => {
  assert.equal(V2_DRILLS.length, 76)

  const knownAudioKeys = new Set<string>(
    Object.keys(WORD_AUDIO_MAP).map((k) => normalizeV2Token(k)),
  )
  for (const lex of EXPANDED_LEXEMES) {
    knownAudioKeys.add(normalizeV2Token(lex.sv))
    knownAudioKeys.add(normalizeV2Token(stripSwedishArticle(lex.sv)))
    knownAudioKeys.add(normalizeV2Token(lex.sv.replace(/^att\s+/i, '')))
    for (const chunk of lex.chunks) {
      knownAudioKeys.add(normalizeV2Token(chunk.sv))
    }
  }
  for (const pair of EXPANDED_MINIMAL_PAIRS) {
    knownAudioKeys.add(normalizeV2Token(pair.wordA))
    knownAudioKeys.add(normalizeV2Token(pair.wordB))
  }

  for (const drill of V2_DRILLS) {
    assert.ok(
      existsSync(join(REPO_ROOT, 'public/audio/sv', drill.audioFile)),
      `Missing V2 full-sentence MP3: ${drill.audioFile}`,
    )
    for (const token of drill.targetTokens) {
      const norm = normalizeV2Token(token)
      assert.ok(
        knownAudioKeys.has(norm),
        `Missing individual tile audio mapping for "${token}" in ${drill.id}`,
      )
    }
  }

  const session = generateV2Session(V2_DRILLS, 8, 'v2-test-seed')
  assert.equal(session.length, 8)
  const uniqueIds = new Set(session.map((q) => q.drill.id))
  assert.equal(uniqueIds.size, 8)

  for (const q of session) {
    const bankOrder = q.bankTokens.map((t) => normalizeV2Token(t.text)).join(' ')
    const targetOrder = q.drill.targetTokens.map(normalizeV2Token).join(' ')
    assert.notEqual(
      bankOrder,
      targetOrder,
      `Bank tokens for ${q.drill.id} must be shuffled differently from target`,
    )
  }

  const drill0 = V2_DRILLS[0] // Idag dricker jag kaffe.
  const exactRes = gradeV2Assembly(drill0, drill0.targetTokens)
  assert.equal(exactRes.correct, true)
  assert.equal(exactRes.isV2InversionMistake, false)

  const svoMistake = gradeV2Assembly(drill0, ['Idag', 'jag', 'dricker', 'kaffe'])
  assert.equal(svoMistake.correct, false)
  assert.equal(svoMistake.isV2InversionMistake, true)

  assert.equal(computeV2RoundXp(7, 8), 25)
  assert.equal(computeV2RoundXp(4, 8), 15)
})

test('en.json and ru.json have 100% key parity and Supabase config guard rejects empty vars', () => {
  const enRaw = JSON.parse(
    readFileSync(join(REPO_ROOT, 'src/i18n/en.json'), 'utf-8'),
  ) as Record<string, unknown>
  const ruRaw = JSON.parse(
    readFileSync(join(REPO_ROOT, 'src/i18n/ru.json'), 'utf-8'),
  ) as Record<string, unknown>

  const enFlat = flattenKeys(enRaw)
  const ruFlat = flattenKeys(ruRaw)

  for (const key of enFlat.keys()) {
    assert.ok(ruFlat.has(key), `Missing key in ru.json: ${key}`)
    assert.ok(
      (ruFlat.get(key) ?? '').trim().length > 0,
      `Empty value in ru.json for: ${key}`,
    )
  }
  for (const key of ruFlat.keys()) {
    if (enFlat.has(key)) continue
    const pluralMatch = /^(.*)_(few|many)$/.exec(key)
    assert.ok(
      pluralMatch && enFlat.has(`${pluralMatch[1]}_one`),
      `Extra unmatched key in ru.json: ${key}`,
    )
  }

  assert.equal(isValidSupabaseConfig('', ''), false)
  assert.equal(isValidSupabaseConfig('https://example.supabase.co', ''), false)
  assert.equal(isValidSupabaseConfig('not-a-url', 'anon-key'), false)
  assert.equal(
    isValidSupabaseConfig('https://example.supabase.co', 'anon-key'),
    true,
  )
})
