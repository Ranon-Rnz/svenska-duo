import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  buildAcceptedAnswers,
  buildOrderedPathNodes,
  createLessonQueueState,
  findNextNodeToUnlock,
  generateLessonSession,
  gradeTileAssembly,
  gradeTypedAnswer,
  recordQueueOutcome,
  startMistakesRetryPass,
  tokenizeSentence,
} from '../src/core/exercises/exerciseEngine.ts'
import type {
  CurriculumBundle,
  FSRSCardRecord,
  Lexeme,
} from '../src/core/types/domain.ts'

const starterBundle = JSON.parse(
  readFileSync(
    join(process.cwd(), 'src/data/curriculum/section-a1-starter.json'),
    'utf-8',
  ),
) as CurriculumBundle

const allUnits = starterBundle.sections.flatMap((s) => s.units)
const allNodes = allUnits.flatMap((u) => u.nodes)
const allLexemes = starterBundle.lexemes
const lexemeMap = new Map<string, Lexeme>(allLexemes.map((l) => [l.id, l]))

function makeCard(
  lexemeId: string,
  overrides: Partial<FSRSCardRecord> = {},
): FSRSCardRecord {
  return {
    id: `card-${lexemeId}`,
    lexemeId,
    due: '2026-12-17T08:00:00.000Z',
    stability: 4,
    stabilityFast: 4,
    difficulty: 5,
    elapsedDays: 1,
    scheduledDays: 4,
    reps: 2,
    lapses: 0,
    learningStep: 0,
    state: 2,
    bucket: 'learning',
    strengthPercent: 80,
    weakScore: 0,
    ...overrides,
  }
}

test('generateLessonSession produces deterministic 10-12 item session covering all 6 exercise kinds', () => {
  const node1 = allNodes.find((n) => n.id === 'sec1-unit1-node1')
  assert.ok(node1)
  const targetLexemes = node1.lexemeIds
    .map((id) => lexemeMap.get(id))
    .filter((l): l is Lexeme => Boolean(l))

  const sessionA = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes,
    cardMap: new Map(),
    seed: 'fixed-seed-42',
    targetCount: 11,
  })
  const sessionB = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes,
    cardMap: new Map(),
    seed: 'fixed-seed-42',
    targetCount: 11,
  })

  assert.deepEqual(sessionA, sessionB)
  assert.ok(sessionA.length >= 10 && sessionA.length <= 12)

  const kinds = new Set(sessionA.map((item) => item.kind))
  assert.deepEqual(
    kinds,
    new Set([
      'intro',
      'multiple_choice',
      'tile_assembly',
      'listening',
      'match_pairs',
      'type_answer',
    ]),
  )

  // Verify every intro lexeme is introduced before any graded exercise on that lexeme
  const introIndexByLexeme = new Map<string, number>()
  sessionA.forEach((item, idx) => {
    if (item.kind === 'intro') {
      introIndexByLexeme.set(item.lexemeId, idx)
    } else if (item.kind !== 'match_pairs') {
      const introIdx = introIndexByLexeme.get(item.lexemeId)
      if (introIdx !== undefined) {
        assert.ok(
          introIdx < idx,
          `Intro for ${item.lexemeId} must appear before quiz index ${idx}`,
        )
      }
    }
  })

  // Verify type_answer exercises appear in the final phase
  const firstTypeIdx = sessionA.findIndex((i) => i.kind === 'type_answer')
  assert.ok(firstTypeIdx >= sessionA.length - 3)

  // Verify multiple_choice always has 4 unique options
  for (const item of sessionA) {
    if (item.kind === 'multiple_choice') {
      assert.equal(item.options.length, 4)
      const uniqueTexts = new Set(item.options.map((o) => o.text.toLowerCase()))
      assert.equal(uniqueTexts.size, 4)
      assert.ok(item.options.some((o) => o.id === item.correctOptionId))
    }
    if (item.kind === 'match_pairs') {
      assert.ok(item.pairs.length >= 4 && item.pairs.length <= 5)
      assert.equal(item.leftItems.length, item.pairs.length)
      assert.equal(item.rightItems.length, item.pairs.length)
    }
  }
})

test('hybrid lesson-mix weaves 1-2 review/weak lexemes without intro cards', () => {
  const node2 = allNodes.find((n) => n.id === 'sec1-unit1-node2')
  assert.ok(node2)
  const targetLexemes = node2.lexemeIds
    .map((id) => lexemeMap.get(id))
    .filter((l): l is Lexeme => Boolean(l))

  const weakReviewWord = lexemeMap.get('sv-tack')
  const strongReviewWord = lexemeMap.get('sv-hej')
  assert.ok(weakReviewWord && strongReviewWord)

  const cardMap = new Map<string, FSRSCardRecord>([
    [weakReviewWord.id, makeCard(weakReviewWord.id, { bucket: 'weak', weakScore: 3 })],
    [strongReviewWord.id, makeCard(strongReviewWord.id, { bucket: 'mastered', reps: 6 })],
  ])

  const session = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes,
    cardMap,
    reviewPoolLexemes: [strongReviewWord, weakReviewWord],
    seed: 'hybrid-mix-seed',
    targetCount: 11,
  })

  const nonIntroIds = new Set(
    session.filter((i) => i.kind !== 'intro').map((i) => i.lexemeId),
  )
  assert.ok(nonIntroIds.has(weakReviewWord.id))
  assert.ok(
    !session.some((i) => i.kind === 'intro' && i.lexemeId === weakReviewWord.id),
  )
})

test('weak_drill and unit_review skip intro cards completely', () => {
  const unit1Words = allLexemes.filter((l) => l.unitId === 'sec1-unit1').slice(0, 6)

  const weakDrill = generateLessonSession({
    mode: 'weak_drill',
    targetLexemes: unit1Words,
    allLexemes,
    cardMap: new Map(),
    seed: 'weak-drill-seed',
    targetCount: 10,
  })
  assert.equal(weakDrill.length, 10)
  assert.equal(weakDrill.some((i) => i.kind === 'intro'), false)
  assert.ok(weakDrill.some((i) => i.kind === 'tile_assembly'))
  assert.ok(weakDrill.some((i) => i.kind === 'listening'))
  assert.ok(weakDrill.some((i) => i.kind === 'type_answer'))

  const unitReview = generateLessonSession({
    mode: 'unit_review',
    targetLexemes: unit1Words,
    allLexemes,
    cardMap: new Map(),
    seed: 'unit-review-seed',
    targetCount: 10,
  })
  assert.equal(unitReview.length, 10)
  assert.equal(unitReview.some((i) => i.kind === 'intro'), false)
})

test('Edge Case 1: Tile Assembly strips trailing punctuation from tokens and grades normalized tokens', () => {
  const tokens = tokenizeSentence('Tack! — Varsågod, här är ditt kaffe.')
  assert.deepEqual(tokens, ['Tack', 'Varsågod', 'här', 'är', 'ditt', 'kaffe'])

  const node1 = allNodes.find((n) => n.id === 'sec1-unit1-node1')
  assert.ok(node1)
  const targetLexemes = node1.lexemeIds
    .map((id) => lexemeMap.get(id))
    .filter((l): l is Lexeme => Boolean(l))

  const session = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes,
    cardMap: new Map(),
    seed: 'punctuation-test',
    targetCount: 12,
  })

  for (const item of session) {
    if (item.kind === 'tile_assembly' || (item.kind === 'listening' && item.variant === 'tile_assembly')) {
      for (const tok of item.bankTokens ?? []) {
        assert.equal(
          /[.,!?;:]$/.test(tok.text),
          false,
          `Bank token "${tok.text}" leaked trailing punctuation`,
        )
      }
      assert.equal(
        gradeTileAssembly(item.correctTokens ?? [], item.correctTokens ?? []),
        true,
      )
      assert.equal(
        gradeTileAssembly(
          (item.correctTokens ?? []).map((t) => `${t.toLowerCase()}.`),
          item.correctTokens ?? [],
        ),
        true,
      )
      assert.equal(
        gradeTileAssembly([...(item.correctTokens ?? [])].reverse(), item.correctTokens ?? []),
        false,
      )
    }
  }
})

test('gradeTypedAnswer handles exact, punctuation/whitespace, stem, Swedish diacritic tip, and wrong inputs', () => {
  const appleLex = lexemeMap.get('sv-apple')
  assert.ok(appleLex)
  const accepted = buildAcceptedAnswers(appleLex)
  assert.ok(accepted.includes('ett äpple'))
  assert.ok(accepted.includes('äpple'))

  // Exact match
  const exact = gradeTypedAnswer('ett äpple', accepted)
  assert.deepEqual(exact, {
    correct: true,
    usedAccentFallback: false,
    matchedAnswer: 'ett äpple',
  })

  // Case, extra spaces & trailing punctuation
  const normalized = gradeTypedAnswer('  ETT   ÄPPLE! ', accepted)
  assert.equal(normalized.correct, true)
  assert.equal(normalized.usedAccentFallback, false)

  // Bare stem accepted
  const stem = gradeTypedAnswer('äpple', accepted)
  assert.equal(stem.correct, true)
  assert.equal(stem.usedAccentFallback, false)

  // Diacritic-folded match (ä -> a) yields pass + accent tip
  const fallback = gradeTypedAnswer('ett apple', accepted)
  assert.equal(fallback.correct, true)
  assert.equal(fallback.usedAccentFallback, true)
  assert.equal(fallback.accentTip, 'ett äpple')

  // å -> a and ö -> o
  const hejdaRes = gradeTypedAnswer('hejda', ['hejdå'])
  assert.equal(hejdaRes.correct, true)
  assert.equal(hejdaRes.usedAccentFallback, true)
  assert.equal(hejdaRes.accentTip, 'hejdå')

  const forlatRes = gradeTypedAnswer('forlat', ['förlåt'])
  assert.equal(forlatRes.correct, true)
  assert.equal(forlatRes.usedAccentFallback, true)
  assert.equal(forlatRes.accentTip, 'förlåt')

  // Wrong / empty
  assert.equal(gradeTypedAnswer('kaffe', accepted).correct, false)
  assert.equal(gradeTypedAnswer('   ', accepted).correct, false)
})

test('mistakes-retry queue logs missed items once without double-penalizing FSRS on retries', () => {
  const targetLexemes = allLexemes.slice(0, 6)
  const items = generateLessonSession({
    mode: 'weak_drill',
    targetLexemes,
    allLexemes,
    cardMap: new Map(),
    seed: 'retry-queue-seed',
    targetCount: 6,
  })
  assert.equal(items.length, 6)

  let state = createLessonQueueState(items)
  const fsrsRecordedDuringRetry: boolean[] = []

  // Answer item 0 wrong, items 1..5 right
  for (let i = 0; i < items.length; i += 1) {
    const out = recordQueueOutcome(state, items[i], i !== 0)
    assert.equal(out.shouldRecordFsrs, true)
    state = out.nextState
  }

  assert.equal(state.phase, 'mistakes_intro')
  assert.equal(state.mistakesQueue.length, 1)
  assert.equal(state.mistakesQueue[0].id, items[0].id)

  // Start Mistakes Review pass
  state = startMistakesRetryPass(state)
  assert.equal(state.phase, 'mistakes_retry')
  assert.equal(state.retryQueue.length, 1)

  // Miss once in retry -> re-queued, NO FSRS penalty
  const retryMiss = recordQueueOutcome(state, state.retryQueue[state.retryIndex], false)
  fsrsRecordedDuringRetry.push(retryMiss.shouldRecordFsrs)
  state = retryMiss.nextState
  assert.equal(state.phase, 'mistakes_retry')
  assert.equal(state.retryQueue.length, 2)
  assert.equal(state.retryIndex, 1)

  // Get it right on second retry -> completes lesson, NO FSRS penalty
  const retryFix = recordQueueOutcome(state, state.retryQueue[state.retryIndex], true)
  fsrsRecordedDuringRetry.push(retryFix.shouldRecordFsrs)
  state = retryFix.nextState

  assert.deepEqual(fsrsRecordedDuringRetry, [false, false])
  assert.equal(state.phase, 'complete')
  assert.equal(state.mistakesFixed, 1)
})

test('Edge Case 3: cross-unit path ordering and unlocking from Unit N trophy to Unit N+1 node 1', () => {
  // Shuffle nodes intentionally to verify buildOrderedPathNodes sorts by unit.order then node.order
  const shuffledNodes = [...allNodes].reverse()
  const ordered = buildOrderedPathNodes(allUnits, shuffledNodes)
  assert.equal(ordered.length, 24)
  assert.equal(ordered[0].id, 'sec1-unit1-node1')
  assert.equal(ordered[5].id, 'sec1-unit1-node6')
  assert.equal(ordered[6].id, 'sec1-unit2-node1')
  assert.equal(ordered[23].id, 'sec1-unit4-node6')

  // Within same unit
  assert.equal(
    findNextNodeToUnlock(ordered, 'sec1-unit1-node1')?.id,
    'sec1-unit1-node2',
  )
  // Cross-unit trophy -> Unit N+1 node 1
  assert.equal(
    findNextNodeToUnlock(ordered, 'sec1-unit1-node6')?.id,
    'sec1-unit2-node1',
  )
  assert.equal(
    findNextNodeToUnlock(ordered, 'sec1-unit2-node6')?.id,
    'sec1-unit3-node1',
  )
  assert.equal(
    findNextNodeToUnlock(ordered, 'sec1-unit3-node6')?.id,
    'sec1-unit4-node1',
  )
  // Final trophy returns null
  assert.equal(findNextNodeToUnlock(ordered, 'sec1-unit4-node6'), null)
})
