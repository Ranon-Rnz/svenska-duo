import { MERGED_LEXEMES, MERGED_MINIMAL_PAIRS } from '../../data/curriculum/curriculumRegistry'
import extraWordAudioMap from '../../data/curriculum/word-audio-map.json'

const EDGE_PUNCTUATION_RE = /^[.,!?;:"'()—–-]+|[.,!?;:"'()—–-]+$/g

export function normalizeSwedishAudioKey(word: string): string {
  return word.trim().replace(EDGE_PUNCTUATION_RE, '').toLowerCase()
}

const SWEDISH_WORD_AUDIO_MAP: Map<string, string> = (() => {
  const map = new Map<string, string>()

  // 1. Extra single-word function words & inflected chunk tokens
  for (const [word, file] of Object.entries(
    extraWordAudioMap as Record<string, string>,
  )) {
    const key = normalizeSwedishAudioKey(word)
    if (key && file && !map.has(key)) {
      map.set(key, file)
    }
  }

  // 2. Lexeme exact forms & bare stems (stripping en / ett / att)
  for (const lex of MERGED_LEXEMES) {
    const exactKey = normalizeSwedishAudioKey(lex.sv)
    if (exactKey && !map.has(exactKey)) {
      map.set(exactKey, lex.audioFile)
    }
    const bareKey = normalizeSwedishAudioKey(
      lex.sv.replace(/^(en|ett|att)\s+/i, ''),
    )
    if (bareKey && !map.has(bareKey)) {
      map.set(bareKey, lex.audioFile)
    }
    for (const chunk of lex.chunks) {
      const chunkKey = normalizeSwedishAudioKey(chunk.sv)
      if (chunkKey && !map.has(chunkKey)) {
        map.set(chunkKey, chunk.audioFile)
      }
    }
  }

  // 3. Minimal pair words
  for (const pair of MERGED_MINIMAL_PAIRS) {
    const keyA = normalizeSwedishAudioKey(pair.wordA)
    if (keyA && !map.has(keyA)) {
      map.set(keyA, pair.audioA)
    }
    const keyB = normalizeSwedishAudioKey(pair.wordB)
    if (keyB && !map.has(keyB)) {
      map.set(keyB, pair.audioB)
    }
  }

  return map
})()

export function resolveSwedishWordAudio(word: string): string | undefined {
  const key = normalizeSwedishAudioKey(word)
  if (!key) return undefined
  return SWEDISH_WORD_AUDIO_MAP.get(key)
}
