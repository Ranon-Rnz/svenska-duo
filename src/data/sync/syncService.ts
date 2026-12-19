import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useSyncExternalStore } from 'react'
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient'
import { supabaseSyncAdapter } from './SyncAdapter'
import { onProgressMutated } from './syncSignal'

export type CloudSyncStatus =
  | 'unconfigured'
  | 'signed_out'
  | 'idle'
  | 'syncing'
  | 'error'
  | 'offline'

export interface CloudSyncState {
  configured: boolean
  status: CloudSyncStatus
  userEmail: string | null
  lastSyncedAt: string | null
  errorMessage: string | null
  awaitingEmailConfirm: boolean
}

const LAST_SYNCED_STORAGE_KEY = 'svenskaduo-last-synced-at'

function readStoredLastSyncedAt(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(LAST_SYNCED_STORAGE_KEY)
    return raw && !Number.isNaN(Date.parse(raw)) ? raw : null
  } catch {
    return null
  }
}

function writeStoredLastSyncedAt(iso: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    if (iso) {
      window.localStorage.setItem(LAST_SYNCED_STORAGE_KEY, iso)
    } else {
      window.localStorage.removeItem(LAST_SYNCED_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

const listeners = new Set<() => void>()

let state: CloudSyncState = {
  configured: isSupabaseConfigured(),
  status: isSupabaseConfigured() ? 'signed_out' : 'unconfigured',
  userEmail: null,
  lastSyncedAt: readStoredLastSyncedAt(),
  errorMessage: null,
  awaitingEmailConfirm: false,
}

function emitState(patch: Partial<CloudSyncState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

const PREVIEW_CLOUD_EMAIL_KEY = '__svenskaduo_preview_cloud_email'
let cachedPreviewEmail: string | null = null
let cachedPreviewState: CloudSyncState | null = null

export function getCloudSyncState(): CloudSyncState {
  if (!state.userEmail) {
    try {
      const previewEmail =
        typeof window !== 'undefined' && window.sessionStorage
          ? window.sessionStorage.getItem(PREVIEW_CLOUD_EMAIL_KEY)?.trim() ||
            null
          : null
      if (previewEmail) {
        if (cachedPreviewState && cachedPreviewEmail === previewEmail) {
          return cachedPreviewState
        }
        cachedPreviewEmail = previewEmail
        cachedPreviewState = {
          configured: true,
          status: 'idle',
          userEmail: previewEmail,
          lastSyncedAt: null,
          errorMessage: null,
          awaitingEmailConfirm: false,
        }
        return cachedPreviewState
      }
    } catch {
      // Ignore storage access errors in restricted environments.
    }
  }
  return state
}

export function subscribeCloudSyncState(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useCloudSyncState(): CloudSyncState {
  return useSyncExternalStore(
    subscribeCloudSyncState,
    getCloudSyncState,
    getCloudSyncState,
  )
}

function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

let inFlightSync: Promise<boolean> | null = null
let pendingFollowUpSync = false

async function executeSyncInternal(): Promise<boolean> {
  const client = getSupabaseClient()
  if (!client) {
    emitState({ configured: false, status: 'unconfigured', errorMessage: null })
    return false
  }

  if (isNavigatorOffline()) {
    emitState({ status: 'offline', errorMessage: null })
    return false
  }

  const {
    data: { session },
  } = await client.auth.getSession()
  if (!session?.user) {
    emitState({
      status: 'signed_out',
      userEmail: null,
      errorMessage: null,
    })
    return false
  }

  emitState({
    status: 'syncing',
    userEmail: session.user.email ?? state.userEmail,
    errorMessage: null,
    awaitingEmailConfirm: false,
  })

  try {
    const result = await supabaseSyncAdapter.syncMerged()
    writeStoredLastSyncedAt(result.mergedAt)
    emitState({
      status: isNavigatorOffline() ? 'offline' : 'idle',
      lastSyncedAt: result.mergedAt,
      errorMessage: null,
    })
    return true
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    emitState({
      status: isNavigatorOffline() ? 'offline' : 'error',
      errorMessage: message,
    })
    return false
  }
}

export async function syncNow(): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    return false
  }
  if (inFlightSync) {
    pendingFollowUpSync = true
    return inFlightSync
  }

  inFlightSync = (async () => {
    let ok = false
    try {
      ok = await executeSyncInternal()
      while (pendingFollowUpSync) {
        pendingFollowUpSync = false
        ok = await executeSyncInternal()
      }
    } finally {
      inFlightSync = null
      pendingFollowUpSync = false
    }
    return ok
  })()

  return inFlightSync
}

export function triggerBackgroundCloudSync(): void {
  if (!isSupabaseConfigured()) return
  if (state.status === 'signed_out' || state.status === 'unconfigured') return
  void syncNow()
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient()
  if (!client) {
    return { ok: false, error: 'Cloud sync is not configured.' }
  }
  emitState({ status: 'syncing', errorMessage: null, awaitingEmailConfirm: false })
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) {
    emitState({
      status: isNavigatorOffline() ? 'offline' : 'error',
      errorMessage: error.message,
    })
    return { ok: false, error: error.message }
  }
  emitState({
    userEmail: data.user?.email ?? email.trim(),
    status: 'idle',
    errorMessage: null,
    awaitingEmailConfirm: false,
  })
  await syncNow()
  return { ok: true }
}

export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<{ ok: boolean; needsConfirmation?: boolean; error?: string }> {
  const client = getSupabaseClient()
  if (!client) {
    return { ok: false, error: 'Cloud sync is not configured.' }
  }
  emitState({ status: 'syncing', errorMessage: null, awaitingEmailConfirm: false })
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
  })
  if (error) {
    emitState({
      status: isNavigatorOffline() ? 'offline' : 'error',
      errorMessage: error.message,
    })
    return { ok: false, error: error.message }
  }

  const hasActiveSession = Boolean(data.session?.user)
  if (!hasActiveSession) {
    emitState({
      status: 'signed_out',
      userEmail: data.user?.email ?? email.trim(),
      errorMessage: null,
      awaitingEmailConfirm: true,
    })
    return { ok: true, needsConfirmation: true }
  }

  emitState({
    userEmail: data.user?.email ?? email.trim(),
    status: 'idle',
    errorMessage: null,
    awaitingEmailConfirm: false,
  })
  await syncNow()
  return { ok: true, needsConfirmation: false }
}

export async function signOutCloud(): Promise<void> {
  const client = getSupabaseClient()
  if (!client) return
  try {
    await client.auth.signOut()
  } finally {
    emitState({
      status: 'signed_out',
      userEmail: null,
      errorMessage: null,
      awaitingEmailConfirm: false,
    })
  }
}

export function initCloudSyncLifecycle(): () => void {
  const client = getSupabaseClient()
  if (!client) {
    emitState({
      configured: false,
      status: 'unconfigured',
      userEmail: null,
      errorMessage: null,
    })
    return () => {}
  }

  let disposed = false

  void client.auth.getSession().then(({ data }) => {
    if (disposed) return
    if (data.session?.user) {
      emitState({
        configured: true,
        userEmail: data.session.user.email ?? null,
        status: isNavigatorOffline() ? 'offline' : 'idle',
      })
      void syncNow()
    } else {
      emitState({
        configured: true,
        userEmail: null,
        status: 'signed_out',
      })
    }
  })

  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((event, session) => {
    if (disposed) return
    if (session?.user) {
      emitState({
        configured: true,
        userEmail: session.user.email ?? null,
        awaitingEmailConfirm: false,
        status: isNavigatorOffline() ? 'offline' : 'idle',
      })
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        void syncNow()
      }
    } else {
      emitState({
        configured: true,
        userEmail: null,
        status: 'signed_out',
      })
    }
  })

  const handleOnline = () => {
    if (state.userEmail) {
      emitState({ status: 'idle', errorMessage: null })
      void syncNow()
    }
  }

  const handleOffline = () => {
    if (state.userEmail) {
      emitState({ status: 'offline' })
    }
  }

  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && state.userEmail) {
      void syncNow()
    }
  }

  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  document.addEventListener('visibilitychange', handleVisibility)
  const unsubscribeProgress = onProgressMutated(() => {
    triggerBackgroundCloudSync()
  })

  let removeAppListener: (() => Promise<void>) | null = null
  if (Capacitor.isNativePlatform()) {
    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive && state.userEmail) {
        void syncNow()
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
      } else {
        removeAppListener = () => handle.remove()
      }
    })
  }

  return () => {
    disposed = true
    subscription.unsubscribe()
    unsubscribeProgress()
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    document.removeEventListener('visibilitychange', handleVisibility)
    if (removeAppListener) {
      void removeAppListener()
    }
  }
}
