import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { APP_VERSION } from '../src/core/appVersion.ts'
import type { CurriculumBundle, FSRSCardRecord } from '../src/core/types/domain.ts'
import {
  createFeedbackService,
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  type FeedbackDraft,
  type FeedbackRow,
  type SendOutcome,
} from '../src/data/feedback/feedbackService.ts'
import {
  buildCourseOrder,
  DEFAULT_WORDS_FILTER,
  isWordsFilterActive,
  selectWords,
  type SelectWordsInput,
  type WordCategoryFilter,
} from '../src/features/words/wordsFilter.ts'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf-8')
const bundles = ['a0-alphabet', 'a1-starter', 'a1-expansion', 'a2-core'].map(
  (name) => JSON.parse(read(`src/data/curriculum/section-${name}.json`)) as CurriculumBundle,
)
const lexemes = bundles.flatMap((b) => b.lexemes)
const courseOrder = buildCourseOrder(bundles.flatMap((b) => b.sections.flatMap((s) => s.units)))

function card(lexemeId: string, patch: Partial<FSRSCardRecord>): [string, FSRSCardRecord] {
  return [
    lexemeId,
    { id: lexemeId, lexemeId, reps: 1, bucket: 'learning', strengthPercent: 50, ...patch } as FSRSCardRecord,
  ]
}
const cards = new Map([
  card('sv-hej', { bucket: 'mastered', strengthPercent: 95, lastReview: '2026-12-20T10:00:00Z' }),
  card('sv-hund', { bucket: 'weak', strengthPercent: 40, lastReview: '2026-12-22T10:00:00Z' }),
  card('sv-ata', { bucket: 'weak', strengthPercent: 10, lastReview: '2026-12-21T10:00:00Z' }),
  card('sv-kaffe', { bucket: 'learning', strengthPercent: 5, lastReview: '2026-12-19T10:00:00Z' }),
  card('sv-hus', { bucket: 'new', reps: 0, strengthPercent: 0 }),
])
const select = (patch: Partial<SelectWordsInput> = {}) =>
  selectWords({
    lexemes,
    cardByLexemeId: cards,
    courseOrder,
    status: 'all',
    filter: DEFAULT_WORDS_FILTER,
    query: '',
    ...patch,
  }).map((l) => l.id)

test('Words filter: every word is on the path and lands in exactly one level and category', () => {
  assert.equal(courseOrder.size, lexemes.length)
  assert.equal(select().length, lexemes.length)
  assert.equal(isWordsFilterActive(DEFAULT_WORDS_FILTER), false)
  const count = (filter: object) => select({ filter: { ...DEFAULT_WORDS_FILTER, ...filter } }).length
  for (const [level, expected] of [['A0', 24], ['A1', 445], ['A2', 362]] as const) {
    assert.equal(count({ level }), expected, level)
  }
  const categories: WordCategoryFilter[] = ['en', 'ett', 'verb', 'other']
  assert.equal(categories.reduce((sum, category) => sum + count({ category }), 0), lexemes.length)
})

test('Words filter: status, level, category and search combine with AND', () => {
  assert.deepEqual(select({ status: 'weak', filter: { level: 'A1', category: 'verb', sort: 'course' } }), ['sv-ata'])
  assert.deepEqual(select({ status: 'weak', filter: { level: 'A2', category: 'all', sort: 'course' } }), [])
  assert.deepEqual(select({ query: '  ЛИСА ' }), ['sv-rav'])
})

test('Words sorting: course, Swedish alphabet, weak first, recent first', () => {
  assert.equal(select()[0], 'sv-is')
  const sorted = select({ filter: { ...DEFAULT_WORDS_FILTER, sort: 'alphabet' } })
  const bare = sorted.map((id) => lexemes.find((l) => l.id === id)!.sv.replace(/^(en|ett|att) /, ''))
  assert.match(bare[0], /^a/i)
  assert.match(bare.at(-1)!, /^ö/)
  assert.ok(bare.indexOf('år') < bare.indexOf('ägg') && bare.indexOf('ägg') < bare.indexOf('öga'))
  const top = (sort: 'weak' | 'recent') => select({ filter: { ...DEFAULT_WORDS_FILTER, sort } }).slice(0, 5)
  assert.deepEqual(top('weak'), ['sv-ata', 'sv-hund', 'sv-kaffe', 'sv-hej', 'sv-is'])
  assert.deepEqual(top('recent'), ['sv-hund', 'sv-ata', 'sv-hej', 'sv-kaffe', 'sv-is'])
})

function setup(outcome: SendOutcome) {
  const store = new Map<string, string>()
  const state = { outcome, sent: [] as FeedbackRow[] }
  let id = 0
  const service = createFeedbackService({
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    send: async (row) => {
      if (state.outcome === 'sent') state.sent.push(row)
      return state.outcome
    },
    createId: () => `id-${(id += 1)}`,
    now: () => new Date('2026-12-24T12:00:00Z'),
  })
  return { service, state }
}
const draft: FeedbackDraft = {
  category: 'bug',
  message: '  Something broke  ',
  locale: 'ru',
  context: { screen: 'lesson', nodeId: 'sec0-unit1-node1', lexemeId: '', taskText: 'x'.repeat(900) },
}

test('Feedback: sends context and stays within the limits of the SQL table', async () => {
  const { service, state } = setup('sent')
  assert.equal(await service.submit(draft), 'sent')
  assert.equal(service.pendingCount(), 0)
  const row = state.sent[0]
  assert.equal(row.message, 'Something broke')
  assert.equal(row.app_version, APP_VERSION)
  assert.equal(row.node_id, 'sec0-unit1-node1')
  assert.equal(row.lexeme_id, null)
  assert.equal(row.task_text?.length, 500)

  const sql = read('docs/supabase_feedback_migration.sql')
  const grant = /grant insert \(([\s\S]*?)\)/.exec(sql)?.[1] ?? ''
  const granted = grant.split(',').map((c) => c.trim()).sort()
  assert.deepEqual([...Object.keys(row), 'user_id'].sort(), granted)
  for (const category of FEEDBACK_CATEGORIES) assert.ok(sql.includes(`'${category}'`))
  assert.ok(sql.includes(`between 3 and ${FEEDBACK_MESSAGE_MAX}`))
  assert.match(sql, /enable row level security/)
  assert.doesNotMatch(sql, /for (select|update|delete|all)\b/i)
})

test('Feedback: offline messages wait in a bounded queue and are sent once', async () => {
  const { service, state } = setup('failed')
  for (let i = 0; i < 20; i += 1) assert.equal(await service.submit(draft), 'queued')
  assert.equal(await service.submit(draft), 'queue_full')
  assert.equal(service.pendingCount(), 20)
  state.outcome = 'sent'
  await Promise.all([service.flush(), service.flush()])
  assert.equal(service.pendingCount(), 0)
  assert.equal(new Set(state.sent.map((r) => r.id)).size, 20)
  assert.equal(state.sent.length, 20)
})

test('Feedback: a build without a server says so instead of pretending to send', async () => {
  const { service } = setup('not_configured')
  assert.equal(await service.submit(draft), 'not_configured')
  assert.equal(service.pendingCount(), 1)
})

test('One app version everywhere', () => {
  assert.equal(JSON.parse(read('package.json')).version, APP_VERSION)
  assert.equal(JSON.parse(read('package-lock.json')).version, APP_VERSION)
})
