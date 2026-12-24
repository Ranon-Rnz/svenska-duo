export type AudioSpeed = 'normal' | 'slow'

export interface AudioPlayOptions {
  speed?: AudioSpeed
}

export interface AudioPlayResult {
  played: boolean
  /** `superseded`: another clip or stop() took over before this one started. */
  mode: 'asset' | 'silent-fallback' | 'superseded'
}

export interface AudioService {
  playWord(
    textSv: string,
    assetPath?: string,
    options?: AudioPlayOptions,
  ): Promise<AudioPlayResult>
  stop(): void
}

type PitchPreservingAudioElement = HTMLAudioElement & {
  webkitPreservesPitch?: boolean
  mozPreservesPitch?: boolean
}

function resolveAudioUrl(assetPath: string): string {
  const trimmed = assetPath.trim()
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
  }
  const cleanRelative = trimmed
    .replace(/^\/+/, '')
    .replace(/^audio\/sv\/+/, '')
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`
  return `${base}audio/sv/${cleanRelative}`
}

class OfflineAudioService implements AudioService {
  private activeAudio: HTMLAudioElement | null = null

  async playWord(
    _textSv: string,
    assetPath?: string,
    options?: AudioPlayOptions,
  ): Promise<AudioPlayResult> {
    this.stop()

    if (typeof window === 'undefined' || typeof Audio === 'undefined' || !assetPath) {
      return { played: false, mode: 'silent-fallback' }
    }

    const rate = options?.speed === 'slow' ? 0.72 : 1.0
    const url = resolveAudioUrl(assetPath)
    let audio: PitchPreservingAudioElement | null = null

    try {
      audio = new Audio(url) as PitchPreservingAudioElement
      audio.preload = 'auto'
      audio.defaultPlaybackRate = rate
      audio.playbackRate = rate
      audio.preservesPitch = true
      audio.webkitPreservesPitch = true
      audio.mozPreservesPitch = true

      this.activeAudio = audio

      const clearIfActive = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null
        }
      }
      audio.addEventListener('ended', clearIfActive, { once: true })
      audio.addEventListener('error', clearIfActive, { once: true })

      await audio.play()
      if (this.activeAudio !== audio) {
        try {
          audio.pause()
          audio.currentTime = 0
        } catch {
          // Ignore cleanup errors on superseded audio elements.
        }
        return { played: false, mode: 'superseded' }
      }
      return { played: true, mode: 'asset' }
    } catch {
      // A failed load clears activeAudio through its error event; stop() leaves no error.
      const superseded =
        audio !== null && this.activeAudio !== audio && audio.error === null
      if (audio && this.activeAudio === audio) {
        this.stop()
      }
      if (superseded) return { played: false, mode: 'superseded' }
      return { played: false, mode: 'silent-fallback' }
    }
  }

  stop(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause()
        this.activeAudio.currentTime = 0
        this.activeAudio.removeAttribute('src')
        this.activeAudio.load()
      } catch {
        // Ignore cleanup errors on detached audio elements.
      }
      this.activeAudio = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore unsupported speechSynthesis cleanup.
      }
    }
  }
}

export const audioService: AudioService = new OfflineAudioService()
