import { toLocalDateKey } from '../../core/fsrs'
import { syncAdapter, validateSyncSnapshot } from './SyncAdapter'

export interface ExportProgressResult {
  filename: string
  byteCount: number
  cardCount: number
  reviewCount: number
}

export interface ImportProgressResult {
  cardCount: number
  reviewCount: number
  totalXp: number
}

export async function exportProgressJson(): Promise<ExportProgressResult> {
  const snapshot = await syncAdapter.exportSnapshot()
  const json = JSON.stringify(snapshot, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const dateTag = toLocalDateKey(new Date())
  const filename = `svenskaduo-backup-${dateTag}.json`

  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.rel = 'noopener'
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return {
    filename,
    byteCount: blob.size,
    cardCount: snapshot.fsrsCards.length,
    reviewCount: snapshot.reviewLogs.length,
  }
}

export async function importProgressJson(
  file: File,
): Promise<ImportProgressResult> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Selected file is not valid JSON.')
  }

  const snapshot = validateSyncSnapshot(parsed)
  await syncAdapter.importSnapshot(snapshot)

  return {
    cardCount: snapshot.fsrsCards.length,
    reviewCount: snapshot.reviewLogs.length,
    totalXp: snapshot.userStats?.totalXp ?? 0,
  }
}
