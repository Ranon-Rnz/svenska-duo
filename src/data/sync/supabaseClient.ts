import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let cachedClient: SupabaseClient | null = null
let cachedSignature = ''

function readEnvValue(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : ''
}

export function isValidSupabaseConfig(url: string, anonKey: string): boolean {
  if (!url || !anonKey) return false
  return /^https?:\/\/.+/i.test(url)
}

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const env = (import.meta as ImportMeta & { env?: Record<string, unknown> }).env
  const url = readEnvValue(env?.VITE_SUPABASE_URL)
  const anonKey = readEnvValue(env?.VITE_SUPABASE_ANON_KEY)
  return { url, anonKey }
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig()
  return isValidSupabaseConfig(url, anonKey)
}

/**
 * Lazily returns a Supabase client strictly when both VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY are configured and non-empty. Never calls
 * createClient('', '') in unconfigured dev/CI/Playwright environments.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig()
  if (!isValidSupabaseConfig(url, anonKey)) {
    return null
  }
  const sig = `${url}|${anonKey}`
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
    cachedSignature = sig
  }
  return cachedClient
}
