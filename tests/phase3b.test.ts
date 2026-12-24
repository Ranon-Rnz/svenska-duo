import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  generateLessonSession,
  getNextLessonStep,
  getNodeTotalSteps,
  resolveNodeStepsCompleted,
} from '../src/core/exercises/exerciseEngine.ts'
import { buildSevenDayForecast, createNewFsrsCard } from '../src/core/fsrs/fsrsEngine.ts'
import {
  createEmptyDailyQuestActivity,
  evaluateDailyQuests,
  parseDailyQuestActivity,
} from '../src/core/fsrs/questsEngine.ts'
import type { CurriculumBundle, LessonProgress, Lexeme } from '../src/core/types/domain.ts'

const REPO_ROOT = process.cwd()
const A0_BUNDLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/section-a0-alphabet.json'), 'utf-8'),
) as CurriculumBundle
const A1_BUNDLE = JSON.parse(
  readFileSync(join(REPO_ROOT, 'src/data/curriculum/section-a1-starter.json'), 'utf-8'),
) as CurriculumBundle
const MERGED_LEXEMES = [...A1_BUNDLE.lexemes, ...A0_BUNDLE.lexemes]
const MERGED_NODES = [
  ...A0_BUNDLE.sections.flatMap((s) => s.units.flatMap((u) => u.nodes)),
  ...A1_BUNDLE.sections.flatMap((s) => s.units.flatMap((u) => u.nodes)),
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

test('3-step node helpers migrate completed legacy rows to 3/3 and keep review/chest 1-step', () => {
  assert.equal(getNodeTotalSteps('lesson'), 3)
  assert.equal(getNodeTotalSteps('review'), 1)
  assert.equal(getNodeTotalSteps('chest'), 1)

  const legacyCompleted: LessonProgress = {
    nodeId: 'sec1-unit1-node1',
    unitId: 'sec1-unit1',
    status: 'completed',
    completedCount: 4,
    totalSteps: 4,
  }
  assert.equal(resolveNodeStepsCompleted(legacyCompleted, 'lesson'), 3)
  assert.equal(resolveNodeStepsCompleted(legacyCompleted, 'chest'), 1)

  const legacyActive: LessonProgress = {
    nodeId: 'sec1-unit1-node1',
    unitId: 'sec1-unit1',
    status: 'active',
    completedCount: 0,
    totalSteps: 4,
  }
  assert.equal(resolveNodeStepsCompleted(legacyActive, 'lesson'), 0)
  assert.equal(getNextLessonStep(legacyActive, 'lesson'), 1)

  const step1Done: LessonProgress = {
    nodeId: 'sec1-unit1-node1',
    unitId: 'sec1-unit1',
    status: 'active',
    completedCount: 1,
    totalSteps: 3,
    stepsCompleted: 1,
  }
  assert.equal(resolveNodeStepsCompleted(step1Done, 'lesson'), 1)
  assert.equal(getNextLessonStep(step1Done, 'lesson'), 2)

  const step2Done: LessonProgress = {
    ...step1Done,
    completedCount: 2,
    stepsCompleted: 2,
  }
  assert.equal(getNextLessonStep(step2Done, 'lesson'), 3)
})

test('generateLessonSession differentiates progressive Steps 1, 2, and 3', () => {
  const node = MERGED_NODES.find((n) => n.id === 'sec1-unit1-node1')
  assert.ok(node)
  const lexMap = new Map(MERGED_LEXEMES.map((l) => [l.id, l]))
  const targetLexemes = node.lexemeIds
    .map((id) => lexMap.get(id))
    .filter((l): l is Lexeme => Boolean(l))

  const step1 = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes: MERGED_LEXEMES,
    cardMap: new Map(),
    seed: 'step-test',
    lessonStep: 1,
  })
  const step2 = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes: MERGED_LEXEMES,
    cardMap: new Map(),
    seed: 'step-test',
    lessonStep: 2,
  })
  const step3 = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes: MERGED_LEXEMES,
    cardMap: new Map(),
    seed: 'step-test',
    lessonStep: 3,
  })

  assert.ok(step1.some((e) => e.kind === 'intro'))
  assert.equal(step2.some((e) => e.kind === 'intro'), false)
  assert.equal(step3.some((e) => e.kind === 'intro'), false)

  const step3TypeCount = step3.filter((e) => e.kind === 'type_answer').length
  assert.ok(step3TypeCount >= 3, `Expected >=3 type_answer exercises in Step 3, got ${step3TypeCount}`)
})

test('buildSevenDayForecast buckets overdue, today, and +1..+6 due cards accurately', async () => {
  const now = new Date(2026, 11, 17, 10, 0, 0)
  const cOverdue = await createNewFsrsCard('sv-hej', now)
  cOverdue.state = 2
  cOverdue.reps = 2
  cOverdue.due = new Date(2026, 11, 15, 9, 0, 0).toISOString()

  const cToday = await createNewFsrsCard('sv-tack', now)
  cToday.state = 2
  cToday.reps = 1
  cToday.due = new Date(2026, 11, 17, 22, 0, 0).toISOString()

  const cPlus2 = await createNewFsrsCard('sv-ja', now)
  cPlus2.state = 2
  cPlus2.reps = 3
  cPlus2.due = new Date(2026, 11, 19, 14, 0, 0).toISOString()

  const cNew = await createNewFsrsCard('sv-nej', now)
  cNew.state = 0
  cNew.reps = 0

  const cOutOfWindow = await createNewFsrsCard('sv-jag', now)
  cOutOfWindow.state = 2
  cOutOfWindow.reps = 4
  cOutOfWindow.due = new Date(2026, 11, 28, 12, 0, 0).toISOString()

  const forecast = buildSevenDayForecast(
    [cOverdue, cToday, cPlus2, cNew, cOutOfWindow],
    now,
  )

  assert.equal(forecast.length, 7)
  assert.equal(forecast[0].dueCount, 2)
  assert.equal(forecast[1].dueCount, 0)
  assert.equal(forecast[2].dueCount, 1)
  assert.equal(
    forecast.reduce((sum, d) => sum + d.dueCount, 0),
    3,
  )
})

test('daily quests evaluate progress accurately and reset on date change', () => {
  const empty = createEmptyDailyQuestActivity('2026-12-17')
  const qInitial = evaluateDailyQuests(empty, 15, 50)
  assert.equal(qInitial.every((q) => !q.completed), true)
  assert.equal(qInitial[0].current, 15)
  assert.equal(qInitial[0].target, 50)

  const staleParsed = parseDailyQuestActivity(
    JSON.stringify({
      dateKey: '2026-12-16',
      lessonStepsToday: 3,
      flashcardsToday: 12,
      minimalPairsRoundsToday: 1,
      reviewItemsToday: 8,
    }),
    '2026-12-17',
  )
  assert.equal(staleParsed.lessonStepsToday, 0)
  assert.equal(staleParsed.flashcardsToday, 0)

  const activeParsed = parseDailyQuestActivity(
    JSON.stringify({
      dateKey: '2026-12-17',
      lessonStepsToday: 1,
      flashcardsToday: 0,
      minimalPairsRoundsToday: 0,
      reviewItemsToday: 5,
    }),
    '2026-12-17',
  )
  const qDone = evaluateDailyQuests(activeParsed, 50, 50)
  assert.equal(qDone[0].completed, true)
  assert.equal(qDone[1].completed, true)
  assert.equal(qDone[2].completed, true)
})

test('en.json and ru.json share 100% key parity with non-empty values and skeden MP3 exists', () => {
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
      `Empty translation value in ru.json for key: ${key}`,
    )
  }

  for (const key of ruFlat.keys()) {
    if (enFlat.has(key)) continue
    // Allow Russian CLDR plural forms (_few / _many) when base _one/_other exists in en.json
    const pluralMatch = /^(.*)_(few|many)$/.exec(key)
    assert.ok(
      pluralMatch && enFlat.has(`${pluralMatch[1]}_one`),
      `Extra unmatched key in ru.json: ${key}`,
    )
  }

  const wordMap = JSON.parse(
    readFileSync(join(REPO_ROOT, 'src/data/curriculum/word-audio-map.json'), 'utf-8'),
  ) as Record<string, string>
  assert.equal(wordMap['här'], 'word-har-here.mp3')
  assert.ok(existsSync(join(REPO_ROOT, 'public/audio/sv/word-har-here.mp3')))
})
