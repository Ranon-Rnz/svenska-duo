import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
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

export async function triggerSelectionHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.selectionChanged()
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(8)
    }
  } catch {
    // Web or unsupported devices silently ignore haptic errors.
  }
}

export async function triggerLightHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Light })
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(15)
    }
  } catch {
    // Web or unsupported devices silently ignore haptic errors.
  }
}

export async function triggerMediumHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Medium })
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(18)
    }
  } catch {
    // Ignore unsupported platform haptic calls.
  }
}

export async function triggerWrongHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.vibrate({ duration: 12 })
      await sleep(45)
      await Haptics.vibrate({ duration: 20 })
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([12, 45, 20])
    }
  } catch {
    // Ignore unsupported platform haptic calls.
  }
}

export async function triggerLessonCompleteHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.vibrate({ duration: 14 })
      await sleep(50)
      await Haptics.vibrate({ duration: 14 })
      await sleep(50)
      await Haptics.vibrate({ duration: 26 })
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([14, 50, 14, 50, 26])
    }
  } catch {
    // Ignore unsupported platform haptic calls.
  }
}
