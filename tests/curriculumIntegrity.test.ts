import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { buildEnEttNounPool } from '../src/core/enEtt/enEttEngine.ts'
import {
  generateLessonSession,
  reconcileLessonProgress,
} from '../src/core/exercises/exerciseEngine.ts'
import type {
  CourseUnit,
  CurriculumBundle,
  LessonNodeSpec,
  LessonProgress,
  Lexeme,
} from '../src/core/types/domain.ts'
import {
  gradeV2Assembly,
  normalizeV2Token,
  type V2DrillItem,
} from '../src/core/v2/v2Engine.ts'

const REPO_ROOT = process.cwd()
const CURRICULUM_DIR = join(REPO_ROOT, 'src/data/curriculum')
const AUDIO_DIR = join(REPO_ROOT, 'public/audio/sv')

const A0_BUNDLE = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'section-a0-alphabet.json'), 'utf-8'),
) as CurriculumBundle
const A1_STARTER_BUNDLE = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'section-a1-starter.json'), 'utf-8'),
) as CurriculumBundle
const EXPANSION_PATH = join(CURRICULUM_DIR, 'section-a1-expansion.json')
const A1_EXPANSION_BUNDLE: CurriculumBundle | null = existsSync(EXPANSION_PATH)
  ? (JSON.parse(readFileSync(EXPANSION_PATH, 'utf-8')) as CurriculumBundle)
  : null

const V2_DRILLS = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'v2-drills.json'), 'utf-8'),
) as V2DrillItem[]
const WORD_AUDIO_MAP = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'word-audio-map.json'), 'utf-8'),
) as Record<string, string>

function normalizeLemma(sv: string): string {
  return sv
    .trim()
    .toLowerCase()
    .replace(/^(en|ett|att)\s+/i, '')
    .replace(/[.,!?;:"'()—–-]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function isValidMp3File(filename: string): boolean {
  const fullPath = join(AUDIO_DIR, filename)
  if (!existsSync(fullPath)) return false
  const stat = statSync(fullPath)
  if (!stat.isFile() || stat.size < 512) return false
  const buf = readFileSync(fullPath)
  if (buf.length < 4) return false
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true // ID3
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0
}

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

test('Curriculum integrity: zero duplicate IDs/lemmas, legacy preservation, 100% valid MP3s, and EN/RU parity', () => {
  const bundles = [A0_BUNDLE, A1_STARTER_BUNDLE]
  if (A1_EXPANSION_BUNDLE) {
    bundles.push(A1_EXPANSION_BUNDLE)
  }

  const allUnits: CourseUnit[] = bundles.flatMap((b) =>
    b.sections.flatMap((s) => s.units),
  )
  const allNodes: LessonNodeSpec[] = allUnits.flatMap((u) => u.nodes)
  const allLexemes: Lexeme[] = bundles.flatMap((b) => b.lexemes)
  const allMinimalPairs = bundles.flatMap((b) => b.minimalPairs)

  // 1. Unique IDs across units, nodes, lexemes, chunks, minimal pairs, V2 drills
  const unitIds = new Set<string>()
  for (const unit of allUnits) {
    assert.equal(unitIds.has(unit.id), false, `Duplicate unit id: ${unit.id}`)
    unitIds.add(unit.id)
  }

  const nodeIds = new Set<string>()
  for (const node of allNodes) {
    assert.equal(nodeIds.has(node.id), false, `Duplicate node id: ${node.id}`)
    assert.ok(unitIds.has(node.unitId), `Unknown unitId ${node.unitId} on node ${node.id}`)
    nodeIds.add(node.id)
  }

  const lexemeIds = new Set<string>()
  const seenLemmas = new Map<string, string>()
  for (const lex of allLexemes) {
    assert.equal(lexemeIds.has(lex.id), false, `Duplicate lexeme id: ${lex.id}`)
    lexemeIds.add(lex.id)
    assert.ok(unitIds.has(lex.unitId), `Unknown unitId ${lex.unitId} on lexeme ${lex.id}`)

    const norm = normalizeLemma(lex.sv)
    assert.ok(norm.length > 0, `Empty normalized lemma on ${lex.id}`)
    const existingLex = seenLemmas.get(norm)
    assert.equal(
      existingLex,
      undefined,
      `Duplicate normalized lemma "${norm}": ${existingLex} vs ${lex.id}`,
    )
    seenLemmas.set(norm, lex.id)

    assert.equal(lex.distractors.length, 3, `Expected 3 distractors on ${lex.id}`)
    assert.equal(lex.chunks.length, 2, `Expected 2 chunks on ${lex.id}`)
    assert.ok(lex.ipa.trim().length > 0, `Empty IPA on ${lex.id}`)
    assert.ok(lex.frequencyRank >= 1, `Invalid frequencyRank on ${lex.id}`)

    if (lex.partOfSpeech === 'noun' && (lex.gender === 'en' || lex.gender === 'ett')) {
      assert.ok(
        lex.inflections?.definite && lex.inflections.definite.trim().length > 0,
        `Missing definite inflection on ${lex.gender} noun ${lex.id}`,
      )
    }
    if (lex.partOfSpeech === 'verb') {
      assert.ok(
        lex.inflections?.present && lex.inflections?.past && lex.inflections?.supine,
        `Missing verb inflections (present/past/supine) on ${lex.id}`,
      )
    }
  }

  for (const node of allNodes) {
    assert.ok(node.lexemeIds.length >= 1, `Empty lexemeIds on ${node.id}`)
    for (const lid of node.lexemeIds) {
      assert.ok(lexemeIds.has(lid), `Node ${node.id} references unknown lexeme ${lid}`)
    }
  }

  // 2. Preserve legacy Phase 0/1/3B IDs
  assert.ok(allLexemes.length >= 133)
  assert.ok(allNodes.length >= 32)
  for (const legacyId of [
    'sv-glass',
    'sv-sked',
    'sv-hej',
    'sv-hund',
    'sv-hus',
    'sv-vatten',
    'sv-tack',
    'sv-kaffe',
    'sv-ata',
    'sv-ny',
  ]) {
    assert.ok(lexemeIds.has(legacyId), `Missing legacy lexeme ${legacyId}`)
  }
  for (const legacyNode of ['sec0-unit1-node1', 'sec0-unit2-node4', 'sec1-unit1-node1', 'sec1-unit4-node6']) {
    assert.ok(nodeIds.has(legacyNode), `Missing legacy node ${legacyNode}`)
  }

  // 3. Minimal pairs & V2 drills integrity
  const pairIds = new Set<string>()
  for (const pair of allMinimalPairs) {
    assert.equal(pairIds.has(pair.id), false, `Duplicate minimal pair id: ${pair.id}`)
    pairIds.add(pair.id)
    assert.ok(unitIds.has(pair.unitId), `Unknown unitId on pair ${pair.id}`)
  }

  const v2Ids = new Set<string>()
  for (const drill of V2_DRILLS) {
    assert.equal(v2Ids.has(drill.id), false, `Duplicate V2 drill id: ${drill.id}`)
    v2Ids.add(drill.id)
    const exact = gradeV2Assembly(drill, drill.targetTokens)
    assert.equal(exact.correct, true, `V2 drill ${drill.id} failed exact grading`)
  }

  // 4. 100% valid MP3 coverage on disk
  const expectedMp3s = new Set<string>()
  for (const lex of allLexemes) {
    expectedMp3s.add(lex.audioFile)
    for (const chunk of lex.chunks) {
      expectedMp3s.add(chunk.audioFile)
    }
  }
  for (const unit of allUnits) {
    for (const tip of unit.guidebook) {
      for (const ex of tip.examples) {
        expectedMp3s.add(ex.audioFile)
      }
    }
  }
  for (const pair of allMinimalPairs) {
    expectedMp3s.add(pair.audioA)
    expectedMp3s.add(pair.audioB)
  }
  for (const drill of V2_DRILLS) {
    expectedMp3s.add(drill.audioFile)
  }
  for (const file of Object.values(WORD_AUDIO_MAP)) {
    expectedMp3s.add(file)
  }

  const invalidMp3s = [...expectedMp3s].filter((f) => !isValidMp3File(f))
  assert.deepEqual(
    invalidMp3s,
    [],
    `Missing or corrupt MP3 files (${invalidMp3s.length}): ${invalidMp3s.slice(0, 10).join(', ')}`,
  )

  // Verify every token in V2 drills resolves via wordAudioMap/lexemes/chunks
  const knownAudioKeys = new Set<string>(
    Object.keys(WORD_AUDIO_MAP).map((k) => normalizeV2Token(k)),
  )
  for (const lex of allLexemes) {
    knownAudioKeys.add(normalizeV2Token(lex.sv))
    knownAudioKeys.add(normalizeV2Token(lex.sv.replace(/^(en|ett|att)\s+/i, '')))
    for (const chunk of lex.chunks) {
      knownAudioKeys.add(normalizeV2Token(chunk.sv))
    }
  }
  for (const pair of allMinimalPairs) {
    knownAudioKeys.add(normalizeV2Token(pair.wordA))
    knownAudioKeys.add(normalizeV2Token(pair.wordB))
  }
  for (const drill of V2_DRILLS) {
    for (const tok of drill.targetTokens) {
      const norm = normalizeV2Token(tok)
      assert.ok(
        knownAudioKeys.has(norm),
        `Missing token audio mapping for "${tok}" in ${drill.id}`,
      )
    }
  }

  // 5. En/Ett pool & 3-step lesson generation check on expansion units
  const nounPool = buildEnEttNounPool(allLexemes, [], new Set(unitIds), true)
  assert.ok(nounPool.length >= 65)

  if (A1_EXPANSION_BUNDLE) {
    const expUnits = A1_EXPANSION_BUNDLE.sections.flatMap((s) => s.units)
    assert.equal(expUnits.length, 9, '4.2A must add 9 expansion units (sec1-unit5..13)')
    assert.equal(A1_EXPANSION_BUNDLE.lexemes.length, 324, '4.2A must add 324 A1 lexemes')

    // Bilingual RU guidebook parity required across all units when 4.2A is active
    for (const unit of allUnits) {
      for (const tip of unit.guidebook) {
        assert.ok(tip.titleRu && tip.titleRu.trim().length > 0, `Missing titleRu on ${unit.id}/${tip.id}`)
        assert.ok(tip.summaryRu && tip.summaryRu.trim().length > 0, `Missing summaryRu on ${unit.id}/${tip.id}`)
        assert.equal(
          tip.ruleBulletsRu?.length ?? 0,
          tip.ruleBullets.length,
          `ruleBulletsRu count mismatch on ${unit.id}/${tip.id}`,
        )
        for (const ex of tip.examples) {
          assert.ok(ex.ru && ex.ru.trim().length > 0, `Missing ru translation on ${ex.id}`)
        }
      }
    }

    // Spot-check 3-step generation on every expansion lesson node
    const lexById = new Map(allLexemes.map((l) => [l.id, l]))
    for (const unit of expUnits) {
      for (const node of unit.nodes) {
        if (node.kind !== 'lesson') continue
        const targetLexemes = node.lexemeIds
          .map((id) => lexById.get(id))
          .filter((l): l is Lexeme => Boolean(l))
        const step1 = generateLessonSession({
          mode: 'lesson',
          targetLexemes,
          allLexemes,
          cardMap: new Map(),
          seed: `${node.id}-s1`,
          lessonStep: 1,
        })
        const step3 = generateLessonSession({
          mode: 'lesson',
          targetLexemes,
          allLexemes,
          cardMap: new Map(),
          seed: `${node.id}-s3`,
          lessonStep: 3,
        })
        assert.ok(step1.length >= 6, `Empty step 1 on ${node.id}`)
        assert.ok(step3.some((e) => e.kind === 'type_answer'), `Missing type_answer in step 3 on ${node.id}`)
      }
    }
  }

  // 6. 100% EN / RU i18n parity
  const enRaw = JSON.parse(readFileSync(join(REPO_ROOT, 'src/i18n/en.json'), 'utf-8')) as Record<string, unknown>
  const ruRaw = JSON.parse(readFileSync(join(REPO_ROOT, 'src/i18n/ru.json'), 'utf-8')) as Record<string, unknown>
  const enFlat = flattenKeys(enRaw)
  const ruFlat = flattenKeys(ruRaw)
  for (const key of enFlat.keys()) {
    assert.ok(ruFlat.has(key), `Missing key in ru.json: ${key}`)
    assert.ok((ruFlat.get(key) ?? '').trim().length > 0, `Empty value in ru.json for ${key}`)
  }
})

test('Additive upgrade & Supabase snapshot restore unlock sec1-unit5-node1 when sec1-unit4-node6 is completed', () => {
  const starterUnits = [...A0_BUNDLE.sections[0].units, ...A1_STARTER_BUNDLE.sections[0].units]
  const starterNodes = starterUnits.flatMap((u) => u.nodes)

  const unit5Node1: LessonNodeSpec = {
    id: 'sec1-unit5-node1',
    unitId: 'sec1-unit5',
    order: 1,
    title: 'Identity & Work',
    subtitle: 'First steps',
    kind: 'lesson',
    xpReward: 20,
    offsetX: 0,
    lexemeIds: ['sv-hej'],
  }
  const unit5: CourseUnit = {
    id: 'sec1-unit5',
    sectionId: 'sec1',
    order: 5,
    cefr: 'A1',
    title: 'Identity, Work & Bag',
    subtitle: 'Unit 5',
    theme: 'identity',
    accentColor: 'green',
    guidebook: [],
    nodes: [unit5Node1],
  }

  // Simulate v0.4 user who completed all 24 nodes in sec1-unit1..4
  const existingProgress: LessonProgress[] = starterNodes.map((n) => ({
    nodeId: n.id,
    unitId: n.unitId,
    status: 'completed',
    completedCount: n.kind === 'lesson' ? 3 : 1,
    totalSteps: n.kind === 'lesson' ? 3 : 1,
    stepsCompleted: n.kind === 'lesson' ? 3 : 1,
    lastCompletedAt: '2026-12-18T08:00:00.000Z',
  }))

  const expandedUnits = [...starterUnits, unit5]
  const expandedNodes = [...starterNodes, unit5Node1]

  const firstPass = reconcileLessonProgress(existingProgress, expandedUnits, expandedNodes)
  assert.equal(firstPass.deleteIds.length, 0)
  const unlockedNode = firstPass.upsertRows.find((r) => r.nodeId === 'sec1-unit5-node1')
  assert.ok(unlockedNode, 'sec1-unit5-node1 must be created on additive upgrade')
  assert.equal(unlockedNode.status, 'active', 'sec1-unit5-node1 must unlock automatically')
  assert.equal(unlockedNode.totalSteps, 3)

  // Verify idempotency on second pass
  const mergedRows = [...existingProgress, ...firstPass.upsertRows]
  const secondPass = reconcileLessonProgress(mergedRows, expandedUnits, expandedNodes)
  assert.equal(secondPass.upsertRows.length, 0, 'Second reconcile pass must be a no-op')
})
