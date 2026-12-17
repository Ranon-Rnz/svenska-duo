export interface AudioPlayResult {
  played: boolean
  mode: 'asset' | 'speech-fallback' | 'stub'
}

export interface AudioService {
  playWord(textSv: string, assetPath?: string): Promise<AudioPlayResult>
  stop(): void
}

class Phase0AudioService implements AudioService {
  async playWord(textSv: string, _assetPath?: string): Promise<AudioPlayResult> {
    // Phase 3 replaces this with bundled offline neural MP3 playback.
    if (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    ) {
      try {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(textSv)
        utterance.lang = 'sv-SE'
        utterance.rate = 0.9
        window.speechSynthesis.speak(utterance)
        return { played: true, mode: 'speech-fallback' }
      } catch {
        return { played: false, mode: 'stub' }
      }
    }
    return { played: false, mode: 'stub' }
  }

  stop(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }
}

export const audioService: AudioService = new Phase0AudioService()
