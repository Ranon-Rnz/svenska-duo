import { audioService } from './audioService'
import { sfxService } from './sfxService'
import { resolveSwedishWordAudio } from './wordAudioMap'

/** Plays the exact word on a tile; clicks when there is no recording of that very form. */
export async function playSwedishWord(text: string, audioFile?: string): Promise<void> {
  const file = audioFile ?? resolveSwedishWordAudio(text)
  if (file) {
    const result = await audioService.playWord(text, file)
    if (result.mode !== 'silent-fallback') return
  }
  sfxService.playTapClick()
}

/** Adding a tile speaks the word; taking it back stops the voice and clicks softly. */
export function playTileTap(text: string, removing: boolean, isSwedish = true): void {
  if (removing) {
    audioService.stop()
    sfxService.playRemoveClick()
  } else if (isSwedish) {
    void playSwedishWord(text)
  } else {
    sfxService.playTapClick()
  }
}
