import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  buildOrderedPathNodes,
  findNextNodeToUnlock,
  generateLessonSession,
  gradeTypedAnswer,
} from '../src/core/exercises/exerciseEngine.ts'
import {
  generateMinimalPairRound,
  mergeMinimalPairOutcomes,
  summarizeMinimalPairStats,
} from '../src/core/minimalPairs/minimalPairsEngine.ts'
import type { CurriculumBundle, Lexeme } from '../src/core/types/domain.ts'
import { isAudioReady } from './helpers/audioFiles.ts'

const a0Bundle = JSON.parse(
  readFileSync(
    join(process.cwd(), 'src/data/curriculum/section-a0-alphabet.json'),
    'utf-8',
  ),
) as CurriculumBundle

const a1Bundle = JSON.parse(
  readFileSync(
    join(process.cwd(), 'src/data/curriculum/section-a1-starter.json'),
    'utf-8',
  ),
) as CurriculumBundle

const wordAudioMap = JSON.parse(
  readFileSync(
    join(process.cwd(), 'src/data/curriculum/word-audio-map.json'),
    'utf-8',
  ),
) as Record<string, string>

const mergedUnits = [
  ...a0Bundle.sections.flatMap((s) => s.units),
  ...a1Bundle.sections.flatMap((s) => s.units),
]
const mergedNodes = mergedUnits.flatMap((u) => u.nodes)
const mergedLexemes = [...a1Bundle.lexemes, ...a0Bundle.lexemes]
const mergedMinimalPairs = [...a1Bundle.minimalPairs, ...a0Bundle.minimalPairs]

function bareLemma(sv: string): string {
  return sv
    .trim()
    .toLowerCase()
    .replace(/^(en|ett|att)\s+/i, '')
}

test('Section A0 and Section A1 have zero duplicate lemmas or IDs', () => {
  assert.equal(a0Bundle.lexemes.length, 24)
  assert.equal(a1Bundle.lexemes.length, 113)
  assert.equal(mergedLexemes.length, 137)
  assert.equal(mergedMinimalPairs.length, 16)

  const a1Ids = new Set(a1Bundle.lexemes.map((l) => l.id))
  const a1Exact = new Set(a1Bundle.lexemes.map((l) => l.sv.trim().toLowerCase()))
  const a1Bare = new Set(a1Bundle.lexemes.map((l) => bareLemma(l.sv)))

  for (const lex of a0Bundle.lexemes) {
    assert.equal(a1Ids.has(lex.id), false, `Duplicate lexeme id: ${lex.id}`)
    assert.equal(
      a1Exact.has(lex.sv.trim().toLowerCase()),
      false,
      `Duplicate exact lemma: ${lex.sv}`,
    )
    assert.equal(
      a1Bare.has(bareLemma(lex.sv)),
      false,
      `Duplicate bare lemma: ${lex.sv}`,
    )
    assert.equal(lex.chunks.length, 2)
    assert.equal(lex.distractors.length, 3)
  }
})

test('Section A0 lessons train sounds and words without typing', () => {
  const lexMap = new Map<string, Lexeme>(mergedLexemes.map((l) => [l.id, l]))
  const a0Node1 = mergedNodes.find((n) => n.id === 'sec0-unit1-node1')
  assert.ok(a0Node1)
  const targetLexemes = a0Node1.lexemeIds
    .map((id) => lexMap.get(id))
    .filter((l): l is Lexeme => Boolean(l))

  const session = generateLessonSession({
    mode: 'lesson',
    targetLexemes,
    allLexemes: mergedLexemes,
    cardMap: new Map(),
    seed: 'a0-test-seed',
    soundItems: a0Bundle.soundItems,
    targetCount: 11,
  })
  assert.equal(session.length, 11)
  assert.ok(session.some((item) => item.kind === 'intro'))
  assert.ok(session.some((item) => item.kind === 'match_pairs'))
  assert.ok(session.some((item) => item.kind === 'sound_choice'))
  assert.ok(session.every((item) => item.kind !== 'type_answer'))
})

test('gradeTypedAnswer supports compound spacing and Duolingo typo tolerance without forgiving 2-3 letter words', () => {
  // Compound spacing: hej då <-> hejdå
  const compoundSpaced = gradeTypedAnswer('hej då', ['hejdå'])
  assert.equal(compoundSpaced.correct, true)
  assert.equal(compoundSpaced.usedAccentFallback, false)

  const compoundJoined = gradeTypedAnswer('hejdå', ['hej då'])
  assert.equal(compoundJoined.correct, true)
  assert.equal(compoundJoined.usedAccentFallback, false)

  // 1-char typo on diacritic-folded word len >= 4
  const typoFolded = gradeTypedAnswer('hejdd', ['hejdå'])
  assert.equal(typoFolded.correct, true)
  assert.equal(typoFolded.matchQuality, 'typo')
  assert.equal(typoFolded.typoTip, 'hejdå')

  // Adjacent swap (Damerau-Levenshtein distance = 1)
  const swapTypo = gradeTypedAnswer('hedjå', ['hejdå'])
  assert.equal(swapTypo.correct, true)
  assert.equal(swapTypo.matchQuality, 'typo')

  // Missing char & extra char
  const missingChar = gradeTypedAnswer('äple', ['ett äpple', 'äpple'])
  assert.equal(missingChar.correct, true)
  assert.equal(missingChar.matchQuality, 'typo')

  const extraChar = gradeTypedAnswer('kafffe', ['kaffe'])
  assert.equal(extraChar.correct, true)
  assert.equal(extraChar.matchQuality, 'typo')

  // Diacritic-folded match sets matchQuality: 'accent_tip'
  const accentFolded = gradeTypedAnswer('hejda', ['hejdå'])
  assert.equal(accentFolded.correct, true)
  assert.equal(accentFolded.matchQuality, 'accent_tip')

  // Single noun with article (bare len 10 < 12) only allows 1 edit, not 2
  const twoTyposShortNoun = gradeTypedAnswer('en rstaurag', ['en restaurang'])
  assert.equal(twoTyposShortNoun.correct, false)
  assert.equal(twoTyposShortNoun.matchQuality, 'wrong')

  // Longer sentence (len >= 12) allows up to 2 edits
  const sentenceTypo = gradeTypedAnswer('Jag dricker kaff med mjolk', [
    'Jag dricker kaffe med mjölk',
  ])
  assert.equal(sentenceTypo.correct, true)
  assert.equal(sentenceTypo.matchQuality, 'typo')

  // Short words (len <= 3) MUST NOT forgive typos
  for (const [wrong, target] of [
    ['je', 'ja'],
    ['jo', 'ja'],
    ['naj', 'nej'],
    ['em', 'en'],
    ['att', 'ett'],
    ['di', 'du'],
    ['va', 'vi'],
  ] as const) {
    const res = gradeTypedAnswer(wrong, [target])
    assert.equal(
      res.correct,
      false,
      `Short word ${target} falsely accepted ${wrong}`,
    )
    assert.equal(res.matchQuality, 'wrong')
  }
})

test('Every word-audio-map entry and Swedish distractor resolves to a real MP3 file on disk', () => {
  const lexAudio = new Map<string, string>()
  const otherBundles = ['section-a1-expansion.json', 'section-a2-core.json'].map(
    (file) =>
      JSON.parse(
        readFileSync(join(process.cwd(), 'src/data/curriculum', file), 'utf-8'),
      ) as CurriculumBundle,
  )
  for (const lex of [...mergedLexemes, ...otherBundles.flatMap((b) => b.lexemes)]) {
    lexAudio.set(lex.sv.trim().toLowerCase(), lex.audioFile)
  }
  for (const pair of mergedMinimalPairs) {
    lexAudio.set(pair.wordA, pair.audioA)
    lexAudio.set(pair.wordB, pair.audioB)
  }
  for (const [word, file] of Object.entries(wordAudioMap)) {
    assert.ok(
      isAudioReady(file),
      `Missing word-audio-map MP3 ${file} for ${word}`,
    )
    lexAudio.set(word.trim().toLowerCase(), file)
  }
  for (const lex of mergedLexemes) {
    for (const dist of lex.distractors) {
      const key = dist.trim().toLowerCase()
      const file = lexAudio.get(key)
      assert.ok(file, `Distractor '${dist}' on ${lex.id} has no audio mapping`)
      assert.ok(
        isAudioReady(file),
        `Missing distractor MP3 ${file}`,
      )
    }
  }
})

test('Minimal Pairs session generation and accuracy persistence helpers', () => {
  assert.equal(mergedMinimalPairs.length, 16)
  for (const pair of mergedMinimalPairs) {
    assert.ok(
      isAudioReady(pair.audioA),
      `Missing MP3 ${pair.audioA}`,
    )
    assert.ok(
      isAudioReady(pair.audioB),
      `Missing MP3 ${pair.audioB}`,
    )
  }

  const roundA = generateMinimalPairRound(mergedMinimalPairs, 10, 'seed-1')
  const roundB = generateMinimalPairRound(mergedMinimalPairs, 10, 'seed-1')
  assert.equal(roundA.length, 10)
  assert.deepEqual(roundA, roundB)

  const stats1 = mergeMinimalPairOutcomes(
    {},
    [
      { pairId: 'mp-glas-glass', correct: true },
      { pairId: 'mp-glas-glass', correct: false },
      { pairId: 'mp-tak-tack', correct: true },
    ],
    '2026-12-17T10:00:00.000Z',
  )
  const summary = summarizeMinimalPairStats(stats1)
  assert.equal(summary.totalAttempts, 3)
  assert.equal(summary.totalCorrect, 2)
  assert.equal(summary.accuracyPercent, 67)
  assert.equal(summary.practicedPairsCount, 2)
})

test('Merged A0 + A1 section path ordering places Section 0 before Section 1', () => {
  const ordered = buildOrderedPathNodes(mergedUnits, [...mergedNodes].reverse())
  assert.equal(ordered.length, 32)
  assert.equal(ordered[0].id, 'sec0-unit1-node1')
  assert.equal(ordered[3].id, 'sec0-unit1-node4')
  assert.equal(ordered[4].id, 'sec0-unit2-node1')
  assert.equal(ordered[7].id, 'sec0-unit2-node4')
  assert.equal(ordered[8].id, 'sec1-unit1-node1')
  assert.equal(ordered[31].id, 'sec1-unit4-node6')

  assert.equal(
    findNextNodeToUnlock(ordered, 'sec0-unit1-node4')?.id,
    'sec0-unit2-node1',
  )
  assert.equal(
    findNextNodeToUnlock(ordered, 'sec1-unit4-node6'),
    null,
  )
})
