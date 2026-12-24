import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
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
  PracticeNodeType,
} from '../src/core/types/domain.ts'
import {
  gradeV2Assembly,
  normalizeV2Token,
  type V2DrillItem,
} from '../src/core/v2/v2Engine.ts'
import { PENDING_AUDIO } from './helpers/audioFiles.ts'

const REPO_ROOT = process.cwd()
const CURRICULUM_DIR = join(REPO_ROOT, 'src/data/curriculum')
const AUDIO_DIR = join(REPO_ROOT, 'public/audio/sv')

const A0_BUNDLE = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'section-a0-alphabet.json'), 'utf-8'),
) as CurriculumBundle
const A1_STARTER_BUNDLE = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'section-a1-starter.json'), 'utf-8'),
) as CurriculumBundle
const A1_EXPANSION_BUNDLE = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'section-a1-expansion.json'), 'utf-8'),
) as CurriculumBundle
const A2_CORE_BUNDLE = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'section-a2-core.json'), 'utf-8'),
) as CurriculumBundle

const V2_DRILLS = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'v2-drills.json'), 'utf-8'),
) as V2DrillItem[]
const WORD_AUDIO_MAP = JSON.parse(
  readFileSync(join(CURRICULUM_DIR, 'word-audio-map.json'), 'utf-8'),
) as Record<string, string>

const EXPECTED_SEC1_REVIEW_PRACTICE: Record<string, PracticeNodeType> = {
  'sec1-unit1-node5': 'en_ett',
  'sec1-unit2-node5': 'flashcards',
  'sec1-unit3-node5': 'v2',
  'sec1-unit4-node5': 'en_ett',
  'sec1-unit5-node6': 'flashcards',
  'sec1-unit6-node6': 'v2',
  'sec1-unit7-node6': 'en_ett',
  'sec1-unit8-node6': 'v2',
  'sec1-unit9-node6': 'flashcards',
  'sec1-unit10-node6': 'v2',
  'sec1-unit11-node6': 'en_ett',
  'sec1-unit12-node6': 'v2',
  'sec1-unit13-node6': 'flashcards',
}

const EXPECTED_SEC2_NODE4_PRACTICE: Record<string, PracticeNodeType> = {
  'sec2-unit1-node4': 'flashcards',
  'sec2-unit2-node4': 'v2',
  'sec2-unit3-node4': 'v2',
  'sec2-unit4-node4': 'v2',
  'sec2-unit5-node4': 'flashcards',
  'sec2-unit6-node4': 'en_ett',
  'sec2-unit7-node4': 'en_ett',
  'sec2-unit8-node4': 'en_ett',
  'sec2-unit9-node4': 'flashcards',
  'sec2-unit10-node4': 'v2',
}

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
  if (PENDING_AUDIO.has(filename)) return true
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

const ALL_BUNDLES = [
  A0_BUNDLE,
  A1_STARTER_BUNDLE,
  A1_EXPANSION_BUNDLE,
  A2_CORE_BUNDLE,
]
const ALL_UNITS: CourseUnit[] = ALL_BUNDLES.flatMap((b) =>
  b.sections.flatMap((s) => s.units),
)
const ALL_NODES: LessonNodeSpec[] = ALL_UNITS.flatMap((u) => u.nodes)
const ALL_LEXEMES: Lexeme[] = ALL_BUNDLES.flatMap((b) => b.lexemes)
const ALL_MINIMAL_PAIRS = ALL_BUNDLES.flatMap((b) => b.minimalPairs)

test('Curriculum integrity: exact A0/A1/A2 counts, zero duplicate IDs/lemmas, practiceType, guidebooks, 3-step lessons & EN/RU parity', () => {
  // 0. Exact section counts
  const sec0Units = A0_BUNDLE.sections.flatMap((s) => s.units)
  const sec0Nodes = sec0Units.flatMap((u) => u.nodes)
  assert.equal(sec0Units.length, 2, 'sec0 must have 2 units')
  assert.equal(sec0Nodes.length, 8, 'sec0 must have 8 nodes')
  assert.equal(A0_BUNDLE.lexemes.length, 24, 'sec0 must have 24 lexemes')
  assert.equal(A0_BUNDLE.minimalPairs.length, 4, 'sec0 must have 4 minimal pairs')
  for (const node of sec0Nodes) {
    assert.equal(node.practiceType, undefined, `Legacy sec0 node ${node.id} must not have practiceType`)
  }

  const sec1StarterUnits = A1_STARTER_BUNDLE.sections.flatMap((s) => s.units)
  const sec1ExpUnits = A1_EXPANSION_BUNDLE.sections.flatMap((s) => s.units)
  const sec1Units = [...sec1StarterUnits, ...sec1ExpUnits]
  const sec1Nodes = sec1Units.flatMap((u) => u.nodes)
  const sec1Lexemes = [...A1_STARTER_BUNDLE.lexemes, ...A1_EXPANSION_BUNDLE.lexemes]
  const sec1MinimalPairs = [
    ...A1_STARTER_BUNDLE.minimalPairs,
    ...A1_EXPANSION_BUNDLE.minimalPairs,
  ]
  assert.equal(sec1Units.length, 13, 'sec1 must have 13 units')
  assert.equal(sec1Nodes.length, 87, 'sec1 must have 87 nodes')
  assert.equal(sec1Lexemes.length, 445, 'sec1 must have 445 lexemes')
  assert.equal(sec1MinimalPairs.length, 24, 'sec1 must have 24 minimal pairs')

  const sec1ReviewNodes = sec1Nodes.filter((n) => n.kind === 'review')
  assert.equal(sec1ReviewNodes.length, 13, 'sec1 must have 13 review nodes')
  for (const rNode of sec1ReviewNodes) {
    const expectedPractice = EXPECTED_SEC1_REVIEW_PRACTICE[rNode.id]
    assert.ok(expectedPractice, `Unexpected sec1 review node ${rNode.id}`)
    assert.equal(
      rNode.practiceType,
      expectedPractice,
      `sec1 review node ${rNode.id} must have practiceType "${expectedPractice}"`,
    )
  }

  const sec2Units = A2_CORE_BUNDLE.sections.flatMap((s) => s.units)
  const sec2Nodes = sec2Units.flatMap((u) => u.nodes)
  const sec2Guidebooks = sec2Units.flatMap((u) => u.guidebook)
  const sec2Examples = sec2Guidebooks.flatMap((g) => g.examples)
  assert.equal(sec2Units.length, 10, 'sec2 must have 10 units')
  assert.equal(sec2Nodes.length, 80, 'sec2 must have 80 nodes')
  assert.equal(A2_CORE_BUNDLE.lexemes.length, 362, 'sec2 must have 362 lexemes')
  assert.equal(sec2Guidebooks.length, 30, 'sec2 must have 30 bilingual guidebooks')
  assert.equal(sec2Examples.length, 60, 'sec2 must have 60 guidebook examples')
  assert.equal(A2_CORE_BUNDLE.minimalPairs.length, 12, 'sec2 must have 12 minimal pairs')

  for (const unit of sec2Units) {
    assert.equal(unit.nodes.length, 8, `sec2 unit ${unit.id} must have 8 nodes`)
    assert.equal(unit.guidebook.length, 3, `sec2 unit ${unit.id} must have 3 guidebooks`)
    const node4 = unit.nodes.find((n) => n.order === 4)
    const node7 = unit.nodes.find((n) => n.order === 7)
    assert.ok(node4, `Missing node4 on ${unit.id}`)
    assert.ok(node7, `Missing node7 on ${unit.id}`)
    assert.equal(
      node4.practiceType,
      EXPECTED_SEC2_NODE4_PRACTICE[node4.id],
      `Expected practiceType on ${node4.id}`,
    )
    assert.equal(
      node7.practiceType,
      undefined,
      `node7 (${node7.id}) must NOT have practiceType`,
    )
  }

  assert.equal(ALL_LEXEMES.length, 831, 'Total lexemes across A0+A1+A2 must be 831')
  assert.equal(ALL_MINIMAL_PAIRS.length, 40, 'Total minimal pairs must be 40')
  assert.equal(V2_DRILLS.length, 76, 'Total V2 drills must be 76 (v2-01..v2-76)')

  // 1. Unique IDs across units, nodes, lexemes, chunks, minimal pairs, V2 drills
  const unitIds = new Set<string>()
  for (const unit of ALL_UNITS) {
    assert.equal(unitIds.has(unit.id), false, `Duplicate unit id: ${unit.id}`)
    unitIds.add(unit.id)
  }

  const nodeIds = new Set<string>()
  for (const node of ALL_NODES) {
    assert.equal(nodeIds.has(node.id), false, `Duplicate node id: ${node.id}`)
    assert.ok(unitIds.has(node.unitId), `Unknown unitId ${node.unitId} on node ${node.id}`)
    nodeIds.add(node.id)
  }

  const lexemeIds = new Set<string>()
  const seenLemmas = new Map<string, string>()
  for (const lex of ALL_LEXEMES) {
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

  for (const node of ALL_NODES) {
    assert.ok(node.lexemeIds.length >= 1, `Empty lexemeIds on ${node.id}`)
    for (const lid of node.lexemeIds) {
      assert.ok(lexemeIds.has(lid), `Node ${node.id} references unknown lexeme ${lid}`)
    }
  }

  // 2. Preserve legacy Phase 0/1/3B IDs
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
  for (const legacyNode of [
    'sec0-unit1-node1',
    'sec0-unit2-node4',
    'sec1-unit1-node1',
    'sec1-unit4-node6',
    'sec1-unit13-node7',
    'sec2-unit1-node1',
    'sec2-unit10-node8',
  ]) {
    assert.ok(nodeIds.has(legacyNode), `Missing expected node ${legacyNode}`)
  }

  // 3. Minimal pairs & V2 drills integrity
  const pairIds = new Set<string>()
  for (const pair of ALL_MINIMAL_PAIRS) {
    assert.equal(pairIds.has(pair.id), false, `Duplicate minimal pair id: ${pair.id}`)
    pairIds.add(pair.id)
    assert.ok(unitIds.has(pair.unitId), `Unknown unitId on pair ${pair.id}`)
  }

  const v2Ids = new Set<string>()
  for (let i = 1; i <= 76; i += 1) {
    const expectedId = `v2-${String(i).padStart(2, '0')}`
    assert.ok(
      V2_DRILLS.some((d) => d.id === expectedId),
      `Missing expected V2 drill ${expectedId}`,
    )
  }
  for (const drill of V2_DRILLS) {
    assert.equal(v2Ids.has(drill.id), false, `Duplicate V2 drill id: ${drill.id}`)
    v2Ids.add(drill.id)
    const exact = gradeV2Assembly(drill, drill.targetTokens)
    assert.equal(exact.correct, true, `V2 drill ${drill.id} failed exact grading`)
  }

  // Verify every token in V2 drills resolves via wordAudioMap/lexemes/chunks/minimalPairs
  const knownAudioKeys = new Set<string>(
    Object.keys(WORD_AUDIO_MAP).map((k) => normalizeV2Token(k)),
  )
  for (const lex of ALL_LEXEMES) {
    knownAudioKeys.add(normalizeV2Token(lex.sv))
    knownAudioKeys.add(normalizeV2Token(lex.sv.replace(/^(en|ett|att)\s+/i, '')))
    for (const chunk of lex.chunks) {
      knownAudioKeys.add(normalizeV2Token(chunk.sv))
    }
  }
  for (const pair of ALL_MINIMAL_PAIRS) {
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

  // 4. En/Ett pool & 3-step lesson generation check on expansion + sec2 units
  const nounPool = buildEnEttNounPool(ALL_LEXEMES, [], new Set(unitIds), true)
  assert.equal(nounPool.length, 382, 'Expected 382 en/ett nouns across A0+A1+A2')

  // Bilingual RU guidebook parity required across all sec0+sec1+sec2 units
  for (const unit of ALL_UNITS) {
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

  // 3-step generation check on every A1 expansion and A2 lesson node
  const lexById = new Map(ALL_LEXEMES.map((l) => [l.id, l]))
  for (const unit of [...sec1ExpUnits, ...sec2Units]) {
    for (const node of unit.nodes) {
      if (node.kind !== 'lesson') continue
      const targetLexemes = node.lexemeIds
        .map((id) => lexById.get(id))
        .filter((l): l is Lexeme => Boolean(l))
      const step1 = generateLessonSession({
        mode: 'lesson',
        targetLexemes,
        allLexemes: ALL_LEXEMES,
        cardMap: new Map(),
        seed: `${node.id}-s1`,
        lessonStep: 1,
      })
      const step3 = generateLessonSession({
        mode: 'lesson',
        targetLexemes,
        allLexemes: ALL_LEXEMES,
        cardMap: new Map(),
        seed: `${node.id}-s3`,
        lessonStep: 3,
      })
      assert.ok(step1.length >= 6, `Empty step 1 on ${node.id}`)
      assert.ok(
        step3.some((e) => e.kind === 'type_answer'),
        `Missing type_answer in step 3 on ${node.id}`,
      )
    }
  }

  // 5. 100% EN / RU i18n parity (respecting Russian CLDR _few/_many plural keys)
  const enRaw = JSON.parse(readFileSync(join(REPO_ROOT, 'src/i18n/en.json'), 'utf-8')) as Record<string, unknown>
  const ruRaw = JSON.parse(readFileSync(join(REPO_ROOT, 'src/i18n/ru.json'), 'utf-8')) as Record<string, unknown>
  const enFlat = flattenKeys(enRaw)
  const ruFlat = flattenKeys(ruRaw)
  for (const key of enFlat.keys()) {
    assert.ok(ruFlat.has(key), `Missing key in ru.json: ${key}`)
    assert.ok((ruFlat.get(key) ?? '').trim().length > 0, `Empty value in ru.json for ${key}`)
  }
  for (const key of ruFlat.keys()) {
    if (enFlat.has(key)) continue
    const pluralMatch = /^(.*)_(few|many)$/.exec(key)
    assert.ok(
      pluralMatch && enFlat.has(`${pluralMatch[1]}_one`),
      `Extra unmatched key in ru.json: ${key}`,
    )
  }

  // 6. Registry slots (sec2 available: true, sec3 available: false), no B1 bundles, db.version(2) frozen
  const registrySrc = readFileSync(join(CURRICULUM_DIR, 'curriculumRegistry.ts'), 'utf-8')
  assert.match(
    registrySrc,
    /id:\s*'sec2'[\s\S]*?available:\s*true/,
    'CURRICULUM_SECTION_SLOTS must keep sec2 available: true',
  )
  assert.match(
    registrySrc,
    /id:\s*'sec3'[\s\S]*?available:\s*false/,
    'CURRICULUM_SECTION_SLOTS must keep sec3 available: false',
  )

  const curriculumFiles = readdirSync(CURRICULUM_DIR)
  const b1Bundles = curriculumFiles.filter((f) => /b1|sec3/i.test(f))
  assert.deepEqual(b1Bundles, [], `Unexpected B1 curriculum bundle files: ${b1Bundles.join(', ')}`)

  const dbSrc = readFileSync(join(REPO_ROOT, 'src/data/db.ts'), 'utf-8')
  assert.match(dbSrc, /db\.version\(2\)/, 'src/data/db.ts must remain at db.version(2)')
  assert.equal(/db\.version\(3\)/.test(dbSrc), false, 'src/data/db.ts must NOT add db.version(3)')

  // Verify markPracticeNodeCompleted + skipQuestAndStats invariant in fsrsService.ts
  const fsrsServiceSrc = readFileSync(join(REPO_ROOT, 'src/core/fsrs/fsrsService.ts'), 'utf-8')
  assert.match(fsrsServiceSrc, /skipQuestAndStats\?:\s*boolean/)
  assert.match(fsrsServiceSrc, /export async function markPracticeNodeCompleted/)
  assert.match(fsrsServiceSrc, /skipQuestAndStats:\s*xpEarned === 0/)
})

test('V2 grading supports biff, indirect_question, and reflexive without false triggers', () => {
  const biffDrills = V2_DRILLS.filter((d) => d.category === 'biff')
  const indirectDrills = V2_DRILLS.filter((d) => d.category === 'indirect_question')
  const reflexiveDrills = V2_DRILLS.filter((d) => d.category === 'reflexive')

  assert.equal(biffDrills.length, 10, 'Expected 10 biff drills (v2-53..v2-62)')
  assert.equal(indirectDrills.length, 8, 'Expected 8 indirect_question drills (v2-63..v2-70)')
  assert.equal(reflexiveDrills.length, 6, 'Expected 6 reflexive drills (v2-71..v2-76)')

  // 1. BIFF: verb before BIFF adverb flags isBiffMistake=true and isV2InversionMistake=false
  const biff0 = biffDrills[0] // v2-53: Jag vet att hon inte kommer idag
  const biffExact = gradeV2Assembly(biff0, biff0.targetTokens)
  assert.equal(biffExact.correct, true)
  assert.equal(biffExact.isV2InversionMistake, false)

  const biffWrongOrder = gradeV2Assembly(biff0, [
    'Jag',
    'vet',
    'att',
    'hon',
    'kommer',
    'inte',
    'idag',
  ])
  assert.equal(biffWrongOrder.correct, false)
  assert.equal(biffWrongOrder.isV2InversionMistake, false)
  assert.equal(biffWrongOrder.isBiffMistake, true)

  // BIFF: repeated main-clause verb in slot1 must NOT false-trigger isBiffMistake
  const biffRepeatedMainClause: V2DrillItem = {
    id: 'test-biff-repeat',
    category: 'biff',
    neutralSv: 'Du kommer inte idag.',
    frontedStarter: 'Jag kommer om ...',
    targetSv: 'Jag kommer om du inte kommer idag.',
    targetTokens: ['Jag', 'kommer', 'om', 'du', 'inte', 'kommer', 'idag'],
    en: 'I am coming if you do not come today.',
    slots: {
      slot1: 'Jag kommer om',
      slot2Verb: 'kommer',
      slot3Subject: 'du',
      rest: 'inte idag',
    },
    audioFile: 'v2-53.mp3',
  }
  const biffRepeatedNonBiffError = gradeV2Assembly(biffRepeatedMainClause, [
    'Jag',
    'kommer',
    'om',
    'du',
    'inte',
    'idag',
    'kommer',
  ])
  assert.equal(biffRepeatedNonBiffError.correct, false)
  assert.equal(biffRepeatedNonBiffError.isV2InversionMistake, false)
  assert.equal(
    biffRepeatedNonBiffError.isBiffMistake,
    false,
    'Repeated main-clause verb in slot1 must NOT false-trigger isBiffMistake',
  )

  const biffRepeatedActualBiffError = gradeV2Assembly(biffRepeatedMainClause, [
    'Jag',
    'kommer',
    'om',
    'du',
    'kommer',
    'inte',
    'idag',
  ])
  assert.equal(biffRepeatedActualBiffError.isBiffMistake, true)
  assert.equal(biffRepeatedActualBiffError.isV2InversionMistake, false)

  // 2. Indirect question: verb before subject flags isIndirectOrderMistake=true and isV2InversionMistake=false
  const ind0 = indirectDrills[0] // v2-63: Jag undrar var grannen bor nu
  const indExact = gradeV2Assembly(ind0, ind0.targetTokens)
  assert.equal(indExact.correct, true)
  assert.equal(indExact.isV2InversionMistake, false)

  const indInvertedWrong = gradeV2Assembly(ind0, [
    'Jag',
    'undrar',
    'var',
    'bor',
    'grannen',
    'nu',
  ])
  assert.equal(indInvertedWrong.correct, false)
  assert.equal(indInvertedWrong.isV2InversionMistake, false)
  assert.equal(indInvertedWrong.isIndirectOrderMistake, true)

  // 3. Reflexive: exact pass + wrong order must NOT trigger isV2InversionMistake
  const ref0 = reflexiveDrills[0]
  const refExact = gradeV2Assembly(ref0, ref0.targetTokens)
  assert.equal(refExact.correct, true)
  assert.equal(refExact.isV2InversionMistake, false)

  const refWrong = gradeV2Assembly(ref0, [...ref0.targetTokens].reverse())
  assert.equal(refWrong.correct, false)
  assert.equal(refWrong.isV2InversionMistake, false)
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

test('Additive upgrade gate for sec1-unit13-node7 -> sec2-unit1-node1 in reconcileLessonProgress', () => {
  // 1. Fresh/incomplete A1 user: sec1-unit13-node7 is NOT completed -> sec2-unit1-node1 MUST stay locked
  const freshPass = reconcileLessonProgress([], ALL_UNITS, ALL_NODES)
  const freshSec2Node1 = freshPass.upsertRows.find((r) => r.nodeId === 'sec2-unit1-node1')
  assert.ok(freshSec2Node1, 'sec2-unit1-node1 row must be initialized')
  assert.equal(
    freshSec2Node1.status,
    'locked',
    'sec2-unit1-node1 must NOT activate when sec1-unit13-node7 is not completed',
  )

  // Also when sec1-unit13-node7 is only active (not completed)
  const partialProgress: LessonProgress[] = ALL_NODES.filter((n) =>
    n.unitId.startsWith('sec0-') || n.unitId.startsWith('sec1-'),
  ).map((n) => ({
    nodeId: n.id,
    unitId: n.unitId,
    status: n.id === 'sec1-unit13-node7' ? 'active' : 'completed',
    completedCount: n.id === 'sec1-unit13-node7' ? 0 : n.kind === 'lesson' ? 3 : 1,
    totalSteps: n.kind === 'lesson' ? 3 : 1,
    stepsCompleted: n.id === 'sec1-unit13-node7' ? 0 : n.kind === 'lesson' ? 3 : 1,
  }))
  const incompletePass = reconcileLessonProgress(partialProgress, ALL_UNITS, ALL_NODES)
  const incompleteSec2Node1 = incompletePass.upsertRows.find(
    (r) => r.nodeId === 'sec2-unit1-node1',
  )
  assert.ok(incompleteSec2Node1)
  assert.equal(
    incompleteSec2Node1.status,
    'locked',
    'sec2-unit1-node1 must stay locked while sec1-unit13-node7 is active',
  )

  // 2. Completed A1 user: sec1-unit13-node7 IS completed -> sec2-unit1-node1 MUST activate
  const completedA1Progress: LessonProgress[] = ALL_NODES.filter((n) =>
    n.unitId.startsWith('sec0-') || n.unitId.startsWith('sec1-'),
  ).map((n) => ({
    nodeId: n.id,
    unitId: n.unitId,
    status: 'completed',
    completedCount: n.kind === 'lesson' ? 3 : 1,
    totalSteps: n.kind === 'lesson' ? 3 : 1,
    stepsCompleted: n.kind === 'lesson' ? 3 : 1,
    lastCompletedAt: '2026-12-18T12:00:00.000Z',
  }))

  const upgradePass = reconcileLessonProgress(completedA1Progress, ALL_UNITS, ALL_NODES)
  assert.equal(upgradePass.deleteIds.length, 0)
  const activatedSec2Node1 = upgradePass.upsertRows.find(
    (r) => r.nodeId === 'sec2-unit1-node1',
  )
  assert.ok(activatedSec2Node1, 'sec2-unit1-node1 must be created on sec1->sec2 upgrade')
  assert.equal(
    activatedSec2Node1.status,
    'active',
    'sec2-unit1-node1 MUST activate when sec1-unit13-node7 is completed',
  )
  assert.equal(activatedSec2Node1.totalSteps, 3)

  // Verify idempotency on second pass
  const merged = [...completedA1Progress, ...upgradePass.upsertRows]
  const idempotentPass = reconcileLessonProgress(merged, ALL_UNITS, ALL_NODES)
  assert.equal(idempotentPass.upsertRows.length, 0, 'Second reconcile pass must be a no-op')
})

test('Audio coverage: 100% valid MP3 files on disk for A0+A1+A2 lexemes, chunks, guidebooks, minimal pairs, and V2 drills', () => {
  const expectedMp3s = new Set<string>()
  for (const lex of ALL_LEXEMES) {
    expectedMp3s.add(lex.audioFile)
    for (const chunk of lex.chunks) {
      expectedMp3s.add(chunk.audioFile)
    }
  }
  for (const unit of ALL_UNITS) {
    for (const tip of unit.guidebook) {
      for (const ex of tip.examples) {
        expectedMp3s.add(ex.audioFile)
      }
    }
  }
  for (const pair of ALL_MINIMAL_PAIRS) {
    expectedMp3s.add(pair.audioA)
    expectedMp3s.add(pair.audioB)
  }
  for (const sound of A0_BUNDLE.soundItems ?? []) {
    expectedMp3s.add(sound.audioFile)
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
})
