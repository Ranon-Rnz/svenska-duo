type AudioContextConstructor = typeof AudioContext

function getAudioContextClass(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor
    webkitAudioContext?: AudioContextConstructor
  }
  return win.AudioContext ?? win.webkitAudioContext ?? null
}

class WebAudioSfxService {
  private ctx: AudioContext | null = null
  private enabled = true

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
  }

  isEnabled(): boolean {
    return this.enabled
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null
    const Ctx = getAudioContextClass()
    if (!Ctx) return null
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new Ctx()
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Ignore autoplay restriction errors before user gesture.
        })
      }
      return this.ctx
    } catch {
      return null
    }
  }

  private scheduleTone(
    ctx: AudioContext,
    freq: number,
    startOffsetSec: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    endFreq?: number,
  ): void {
    try {
      const now = ctx.currentTime + startOffsetSec
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      if (typeof endFreq === 'number') {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          now + durationSec,
        )
      }

      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now)
      osc.stop(now + durationSec + 0.02)
    } catch {
      // Ignore Web Audio scheduling errors in restricted environments.
    }
  }

  playTapClick(): void {
    const ctx = this.getContext()
    if (!ctx) return
    this.scheduleTone(ctx, 540, 0, 0.045, 0.055, 'triangle', 320)
  }

  /** Barely audible tick for taking a tile back. */
  playRemoveClick(): void {
    const ctx = this.getContext()
    if (!ctx) return
    this.scheduleTone(ctx, 300, 0, 0.03, 0.022, 'triangle', 210)
  }

  playCorrectChime(): void {
    const ctx = this.getContext()
    if (!ctx) return
    // Rising major third / fifth bright chime (C5 -> E5 -> G5)
    this.scheduleTone(ctx, 523.25, 0, 0.14, 0.09, 'sine')
    this.scheduleTone(ctx, 659.25, 0.07, 0.18, 0.1, 'sine')
  }

  playWrongThud(): void {
    const ctx = this.getContext()
    if (!ctx) return
    // Soft non-punishing low descending tone
    this.scheduleTone(ctx, 240, 0, 0.14, 0.08, 'triangle', 170)
    this.scheduleTone(ctx, 185, 0.09, 0.18, 0.07, 'triangle', 140)
  }

  playLessonCompleteFanfare(): void {
    const ctx = this.getContext()
    if (!ctx) return
    // Upbeat 4-note ascending arpeggio (C5 - E5 - G5 - C6)
    this.scheduleTone(ctx, 523.25, 0, 0.16, 0.08, 'triangle')
    this.scheduleTone(ctx, 659.25, 0.09, 0.16, 0.08, 'triangle')
    this.scheduleTone(ctx, 783.99, 0.18, 0.18, 0.09, 'triangle')
    this.scheduleTone(ctx, 1046.5, 0.28, 0.34, 0.11, 'sine')
  }
}

export const sfxService = new WebAudioSfxService()
