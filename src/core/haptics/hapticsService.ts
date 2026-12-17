import { Capacitor } from '@capacitor/core'
import { Haptics } from '@capacitor/haptics'
import { useAppStore } from '../../data/stores/useAppStore'

function isHapticsAllowed(): boolean {
  try {
    return useAppStore.getState().hapticsEnabled
  } catch {
    return true
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function vibrateNativeOrWeb(pattern: number[]): Promise<void> {
  if (!isHapticsAllowed() || pattern.length === 0) return
  try {
    if (Capacitor.isNativePlatform()) {
      for (let i = 0; i < pattern.length; i += 1) {
        const ms = pattern[i]
        if (i % 2 === 0) {
          if (ms > 0) {
            await Haptics.vibrate({ duration: ms })
          }
        } else if (ms > 0) {
          await sleep(ms)
        }
      }
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern.length === 1 ? pattern[0] : pattern)
    }
  } catch {
    // Web or unsupported devices silently ignore haptic errors.
  }
}

/** Tile / choice tap (8ms) — learning exercises only. */
export async function triggerSelectionHaptic(): Promise<void> {
  await vibrateNativeOrWeb([8])
}

/** Correct answer confirmation (22ms). */
export async function triggerCorrectHaptic(): Promise<void> {
  await vibrateNativeOrWeb([22])
}

/** Backward-compatible alias for correct answer light feedback (22ms). */
export async function triggerLightHaptic(): Promise<void> {
  await triggerCorrectHaptic()
}

/** Wrong answer asymmetric double pulse (18ms, 55ms pause, 38ms). */
export async function triggerWrongHaptic(): Promise<void> {
  await vibrateNativeOrWeb([18, 55, 38])
}

/** Lesson / round completion triple pulse (15ms, 45ms, 15ms, 45ms, 35ms). */
export async function triggerLessonCompleteHaptic(): Promise<void> {
  await vibrateNativeOrWeb([15, 45, 15, 45, 35])
}
