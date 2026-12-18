const progressListeners = new Set<() => void>()

export function notifyProgressMutated(): void {
  for (const listener of progressListeners) {
    listener()
  }
}

export function onProgressMutated(listener: () => void): () => void {
  progressListeners.add(listener)
  return () => {
    progressListeners.delete(listener)
  }
}
