import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { State } from 'ts-fsrs'
import {
  computeMasteryBucket,
  createNewFsrsCard,
  formatIntervalLabel,
  getFsrsScheduler,
  getMemoryStrength,
  isCardDue,
  previewRatings,
  rateCard,
  toSchedulerCard,
} from '../src/core/fsrs/fsrsEngine.ts'

test('FSRS-7 creates new card, previews 4 ratings, and preserves stabilityFast/learningStep', async () => {
  const now = new Date('2026-12-17T08:00:00.000Z')
  const fresh = await createNewFsrsCard('sv-hund', now)

  assert.equal(fresh.state, State.New)
  assert.equal(fresh.bucket, 'new')
  assert.equal(fresh.strengthPercent, 0)
  assert.equal(isCardDue(fresh, now), true)

  const previews = await previewRatings(fresh, now)
  assert.equal(previews.length, 4)
  assert.deepEqual(
    previews.map((p) => p.rating),
    ['again', 'hard', 'good', 'easy'],
  )
  for (const preview of previews) {
    assert.ok(preview.label.length >= 2)
    assert.ok(new Date(preview.nextDue).getTime() >= now.getTime())
  }

  // Rate Good -> advances into Review/Learning with non-zero stabilityFast
  const afterGood = await rateCard(fresh, 'good', now)
  assert.ok(afterGood.card.stability > 0)
  assert.ok(afterGood.card.stabilityFast > 0)
  assert.equal(afterGood.card.reps, 1)
  assert.equal(afterGood.card.lapses, 0)
  assert.equal(afterGood.log.rating, 3)

  // Verify round-trip into ts-fsrs card preserves stabilityFast & learningStep
  const scheduler = await getFsrsScheduler()
  const hydrated = toSchedulerCard(scheduler, afterGood.card)
  assert.equal(hydrated.stabilityFast, afterGood.card.stabilityFast)
  assert.equal(hydrated.learningStep, afterGood.card.learningStep)

  // Retrievability immediately after review is high, and decays after 10 days
  const memNow = await getMemoryStrength(afterGood.card, now)
  const tenDaysLater = new Date('2026-12-27T08:00:00.000Z')
  const memLater = await getMemoryStrength(afterGood.card, tenDaysLater)
  assert.ok(memNow.retrievabilityPercent >= 90)
  assert.ok(memLater.retrievabilityPercent < memNow.retrievabilityPercent)
})

test('FSRS-7 Again lapse marks weak bucket and resets interval', async () => {
  const t0 = new Date('2026-12-17T08:00:00.000Z')
  const card0 = await createNewFsrsCard('sv-vatten', t0)
  const r1 = await rateCard(card0, 'good', t0)
  const t1 = new Date(r1.card.due)
  const r2 = await rateCard(r1.card, 'again', t1)

  assert.equal(r2.card.lapses, 1)
  assert.equal(r2.card.state, State.Relearning)
  assert.equal(r2.card.bucket, 'weak')
  assert.ok(
    computeMasteryBucket(State.Review, 4, 0, 18, 0) === 'mastered',
  )
  assert.ok(
    computeMasteryBucket(State.Review, 4, 0, 18, 2) === 'weak',
  )
})

test('formatIntervalLabel formats minutes, hours, days, months, years cleanly', () => {
  const now = new Date('2026-12-17T08:00:00.000Z')
  assert.equal(
    formatIntervalLabel(new Date('2026-12-17T08:01:00.000Z'), now, 1 / 1440),
    '1m',
  )
  assert.equal(
    formatIntervalLabel(new Date('2026-12-17T22:00:00.000Z'), now, 14 / 24),
    '14h',
  )
  assert.equal(
    formatIntervalLabel(new Date('2026-12-22T08:00:00.000Z'), now, 5),
    '5d',
  )
  assert.equal(
    formatIntervalLabel(new Date('2027-02-15T08:00:00.000Z'), now, 60),
    '2mo',
  )
  assert.equal(
    formatIntervalLabel(new Date('2028-01-20T08:00:00.000Z'), now, 400),
    '1.1y',
  )
  // Without scheduledDays, remaining time uses dueAt - now (e.g. 12h left on a 5d card)
  assert.equal(
    formatIntervalLabel(new Date('2026-12-17T20:00:00.000Z'), now),
    '12h',
  )
})

test('Starter curriculum JSON matches Phase 1 counts and preserves Phase 0 lexeme IDs', () => {
  const raw = JSON.parse(
    readFileSync(
      join(process.cwd(), 'src/data/curriculum/section-a1-starter.json'),
      'utf-8',
    ),
  ) as {
    sections: Array<{
      units: Array<{
        id: string
        guidebook: unknown[]
        nodes: unknown[]
      }>
    }>
    lexemes: Array<{ id: string; chunks: unknown[]; distractors: unknown[] }>
    minimalPairs: unknown[]
  }

  const units = raw.sections.flatMap((s) => s.units)
  assert.equal(units.length, 4)
  assert.equal(raw.lexemes.length, 113)
  assert.equal(raw.minimalPairs.length, 12)
  assert.equal(
    units.reduce((sum, u) => sum + u.nodes.length, 0),
    24,
  )

  const ids = new Set(raw.lexemes.map((l) => l.id))
  for (const legacyId of [
    'sv-hund',
    'sv-hus',
    'sv-vatten',
    'sv-tack',
    'sv-kaffe',
    'sv-ata',
  ]) {
    assert.ok(ids.has(legacyId), `Missing Phase 0 ID ${legacyId}`)
  }

  for (const lex of raw.lexemes) {
    assert.equal(lex.chunks.length, 2)
    assert.equal(lex.distractors.length, 3)
  }
})
