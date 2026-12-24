import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  generateLessonSession,
  type ExerciseItem,
} from '../src/core/exercises/exerciseEngine.ts'
import { resolveTranslation } from '../src/core/i18n/translation.ts'
import type {
  AppLanguage,
  CurriculumBundle,
  Lexeme,
  SoundItem,
} from '../src/core/types/domain.ts'

const CURRICULUM_DIR = join(process.cwd(), 'src/data/curriculum')

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(CURRICULUM_DIR, file), 'utf-8')) as T
}

const bundles = [
  'section-a0-alphabet.json',
  'section-a1-starter.json',
  'section-a1-expansion.json',
  'section-a2-core.json',
].map((file) => readJson<CurriculumBundle>(file))
const allLexemes = bundles.flatMap((b) => b.lexemes)
const lexemeById = new Map(allLexemes.map((l) => [l.id, l]))
const soundById = new Map((bundles[0].soundItems ?? []).map((s) => [s.id, s]))
const allNodes = bundles.flatMap((b) => b.sections.flatMap((s) => s.units.flatMap((u) => u.nodes)))

const CYRILLIC_RE = /[а-яё]/i

function sessionsFor(prefix: string, language: AppLanguage): ExerciseItem[] {
  const items: ExerciseItem[] = []
  for (const node of allNodes) {
    if (!node.id.startsWith(prefix) || node.practiceType) continue
    const targetLexemes = node.lexemeIds
      .map((id) => lexemeById.get(id))
      .filter((l): l is Lexeme => Boolean(l))
    for (const lessonStep of [1, 2, 3] as const) {
      items.push(
        ...generateLessonSession({
          mode: node.kind === 'lesson' ? 'lesson' : 'unit_review',
          targetLexemes,
          allLexemes,
          cardMap: new Map(),
          seed: `${node.id}-${lessonStep}`,
          lessonStep,
          soundItems: (node.soundIds ?? [])
            .map((id) => soundById.get(id))
            .filter((item): item is SoundItem => Boolean(item)),
          language,
        }),
      )
    }
  }
  return items
}

test('translations use Russian when present and fall back to English otherwise', () => {
  assert.deepEqual(resolveTranslation({ en: 'hour', ru: 'час' }, 'ru'), { text: 'час', lang: 'ru' })
  assert.deepEqual(resolveTranslation({ en: 'hour', ru: 'час' }, 'en'), { text: 'hour', lang: 'en' })
  for (const ru of [undefined, null, '', '  ']) {
    assert.deepEqual(resolveTranslation({ en: 'hour', ru }, 'ru'), { text: 'hour', lang: 'en' })
  }
})

test('A2 lessons show Russian phrases in the Russian interface and never mix languages', () => {
  const phrases = new Map(allLexemes.flatMap((l) => l.chunks.map((c) => [c.sv, c] as const)))
  let russianTiles = 0
  for (const item of sessionsFor('sec2', 'ru')) {
    if (item.kind === 'tile_assembly') {
      assert.equal(item.translationLang, 'ru')
      const translated = item.direction === 'sv_to_en' ? item.targetSentence : item.sourceSentence
      assert.match(translated, CYRILLIC_RE)
      if (item.direction === 'sv_to_en') {
        russianTiles += 1
        assert.ok(item.correctTokens.length <= 4, item.targetSentence)
        assert.ok(item.bankTokens.every((tok) => !/[a-zåäö]{3,}/i.test(tok.text)))
      }
    }
    if (item.kind === 'type_answer' && item.variant === 'cloze_sv') {
      assert.equal(item.promptTranslation, phrases.get(item.audioTextSv ?? '')?.ru)
    }
  }
  assert.ok(russianTiles > 0)
})

test('content without Russian falls back to English without gaps', () => {
  for (const item of sessionsFor('sec1', 'ru')) {
    assert.ok(item.promptText.trim())
    if (item.kind === 'multiple_choice') {
      assert.equal(item.options.length, 4)
      assert.equal(new Set(item.options.map((o) => CYRILLIC_RE.test(o.text))).size, 1)
    }
  }
})

test('the English interface never shows Russian content', () => {
  assert.ok(!CYRILLIC_RE.test(JSON.stringify(sessionsFor('sec2', 'en').filter((i) => i.kind !== 'intro'))))
})

test('A0 trains letters and sounds with one unambiguous answer and no typing', () => {
  const modes = new Set<string>()
  for (const item of sessionsFor('sec0', 'ru')) {
    assert.notEqual(item.kind, 'type_answer')
    if (item.kind !== 'sound_choice') continue
    modes.add(item.mode)
    const labels = item.options.map((o) => o.labelKey ?? o.text)
    assert.equal(new Set(labels).size, labels.length, `Repeated option in ${item.targetText}`)
    assert.equal(item.options.filter((o) => o.id === item.correctOptionId).length, 1)
    assert.equal(item.lexemeId !== '', item.mode === 'article', 'letters have no FSRS card')
    if (item.mode === 'missing_letter') {
      const answer = item.options.find((o) => o.id === item.correctOptionId)
      assert.equal(item.promptText.replace('_', answer?.text ?? ''), item.targetText)
    }
  }
  assert.deepEqual(
    [...modes].sort(),
    ['article', 'hear_letter', 'hear_word', 'missing_letter', 'vowel_length', 'which_sound'],
  )
})

test('verbs carry att and distractors never reveal the answer by their form', () => {
  const marker = (sv: string) => /^(en|ett|att)\s/i.exec(sv)?.[1].toLowerCase() ?? ''
  const isNoun = (sv: string) => ['en', 'ett'].includes(marker(sv))
  for (const lex of allLexemes) {
    if (lex.cefr === 'A2' && lex.partOfSpeech === 'verb') assert.equal(marker(lex.sv), 'att', lex.id)
    for (const distractor of lex.distractors) {
      assert.equal(isNoun(distractor), isNoun(lex.sv), `${lex.id}: ${distractor}`)
      if (marker(lex.sv) === 'att') assert.equal(marker(distractor), 'att', `${lex.id}: ${distractor}`)
    }
  }
})

test('words moved out of A0 keep their IDs and match the level of their unit', () => {
  const unitCefr = new Map(
    bundles.flatMap((b) => b.sections.flatMap((s) => s.units.map((u) => [u.id, u.cefr] as const))),
  )
  for (const lex of allLexemes) assert.equal(lex.cefr, unitCefr.get(lex.unitId), lex.id)
  for (const id of ['mat', 'vila', 'glass', 'garna', 'tak', 'ljus', 'skjorta', 'aka', 'gata']) {
    assert.equal(lexemeById.get(`sv-${id}`)?.cefr, 'A1', id)
  }
  assert.equal(lexemeById.get('sv-villa')?.cefr, 'A2')
  assert.equal(lexemeById.get('sv-matt')?.cefr, 'A2')
})
