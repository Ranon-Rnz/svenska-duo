import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const AUDIO_DIR = join(process.cwd(), 'public/audio/sv')
const PENDING_PATH = join(process.cwd(), 'scripts/content-pipeline/pending-audio.json')

/**
 * Recordings the curriculum already references but generate_audio.py has not produced yet.
 * The generator empties this list, after which every file must exist on disk.
 */
export const PENDING_AUDIO: ReadonlySet<string> = new Set(
  JSON.parse(readFileSync(PENDING_PATH, 'utf-8')) as string[],
)

export function isAudioReady(file: string): boolean {
  return existsSync(join(AUDIO_DIR, file)) || PENDING_AUDIO.has(file)
}
