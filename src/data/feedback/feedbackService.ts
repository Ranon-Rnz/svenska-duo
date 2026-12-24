import { APP_VERSION } from '../../core/appVersion.ts'
import type { AppLanguage } from '../../core/types/domain'
import { getSupabaseClient } from '../sync/supabaseClient.ts'

export type FeedbackCategory = 'swedish_error' | 'bug' | 'suggestion'

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
  'swedish_error',
  'bug',
  'suggestion',
]

/** Limits mirror the CHECK constraints in docs/supabase_feedback_migration.sql. */
export const FEEDBACK_MESSAGE_MAX = 2000
const TASK_TEXT_MAX = 500
const QUEUE_LIMIT = 20
const QUEUE_KEY = 'svenskaduo-feedback-queue'

export interface FeedbackContext {
  screen: string
  sectionId?: string
  unitId?: string
  nodeId?: string
  lexemeId?: string
  taskText?: string
}

export interface FeedbackDraft {
  category: FeedbackCategory
  message: string
  locale: AppLanguage
  context: FeedbackContext
}

export interface FeedbackRow {
  id: string
  category: FeedbackCategory
  message: string
  locale: AppLanguage
  app_version: string
  screen: string
  section_id: string | null
  unit_id: string | null
  node_id: string | null
  lexeme_id: string | null
  task_text: string | null
  client_created_at: string
}

/**
 * - `sent`: stored on the server
 * - `queued`: kept on the device, sent automatically later
 * - `not_configured`: kept on the device, this build has no server to send it to
 * - `queue_full`: not saved, the user keeps the text
 */
export type FeedbackResult = 'sent' | 'queued' | 'not_configured' | 'queue_full'

export type SendOutcome = 'sent' | 'failed' | 'not_configured'

export interface FeedbackDependencies {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  send: (row: FeedbackRow) => Promise<SendOutcome>
  createId: () => string
  now: () => Date
}

export function createFeedbackService(deps: FeedbackDependencies) {
  const readQueue = (): FeedbackRow[] => {
    try {
      const parsed: unknown = JSON.parse(deps.storage.getItem(QUEUE_KEY) ?? '[]')
      return Array.isArray(parsed) ? (parsed as FeedbackRow[]) : []
    } catch {
      return []
    }
  }

  const writeQueue = (rows: FeedbackRow[]): boolean => {
    try {
      deps.storage.setItem(QUEUE_KEY, JSON.stringify(rows))
      return true
    } catch {
      return false
    }
  }

  let flushing: Promise<void> | null = null

  const runFlush = async (): Promise<void> => {
    for (const row of readQueue()) {
      const outcome = await deps.send(row)
      if (outcome === 'not_configured') return
      if (outcome === 'sent') {
        writeQueue(readQueue().filter((queued) => queued.id !== row.id))
      }
    }
  }

  /** Sends everything waiting on the device; concurrent calls share one run. */
  const flush = (): Promise<void> => {
    flushing ??= runFlush().finally(() => {
      flushing = null
    })
    return flushing
  }

  const submit = async (draft: FeedbackDraft): Promise<FeedbackResult> => {
    const { context } = draft
    const row: FeedbackRow = {
      id: deps.createId(),
      category: draft.category,
      message: draft.message.trim().slice(0, FEEDBACK_MESSAGE_MAX),
      locale: draft.locale,
      app_version: APP_VERSION,
      screen: context.screen,
      section_id: context.sectionId ?? null,
      unit_id: context.unitId ?? null,
      node_id: context.nodeId ?? null,
      lexeme_id: context.lexemeId || null,
      task_text: context.taskText?.trim().slice(0, TASK_TEXT_MAX) || null,
      client_created_at: deps.now().toISOString(),
    }

    const outcome = await deps.send(row)
    if (outcome === 'sent') {
      void flush()
      return 'sent'
    }
    const queue = readQueue()
    if (queue.length >= QUEUE_LIMIT || !writeQueue([...queue, row])) return 'queue_full'
    return outcome === 'not_configured' ? 'not_configured' : 'queued'
  }

  return { submit, flush, pendingCount: () => readQueue().length }
}

const DUPLICATE_KEY_CODE = '23505'
const SEND_TIMEOUT_MS = 10_000

async function sendToSupabase(row: FeedbackRow): Promise<SendOutcome> {
  const client = getSupabaseClient()
  if (!client) return 'not_configured'
  // AbortSignal.timeout() is missing in older Android WebViews.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  try {
    const { data } = await client.auth.getSession()
    // No .select(): the table is write-only for clients.
    const { error } = await client
      .from('feedback')
      .insert({ ...row, user_id: data.session?.user.id ?? null })
      .abortSignal(controller.signal)
    // A duplicate means an earlier attempt arrived but its reply was lost.
    return !error || error.code === DUPLICATE_KEY_CODE ? 'sent' : 'failed'
  } catch {
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
}

/** crypto.randomUUID is missing on plain-http pages, getRandomValues is not. */
function createUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

export const feedbackService = createFeedbackService({
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  send: sendToSupabase,
  createId: createUuid,
  now: () => new Date(),
})
