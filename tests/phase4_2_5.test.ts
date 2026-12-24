import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  generateLessonSession,
  type ExerciseItem,
} from '../src/core/exercises/exerciseEngine.ts'
import { resolveTranslation } from '../src/core/i18n/translation.ts'
import type { AppLanguage, CurriculumBundle, Lexeme } from '../src/core/types/domain.ts'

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
