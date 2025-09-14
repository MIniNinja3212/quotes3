import { createClient, SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url || !anon) return null
  if (!client) client = createClient(url, anon)
  return client
}

export function getSupabaseTable(): string {
  return (import.meta.env.VITE_SUPABASE_TABLE as string | undefined) || 'submissions_wide'
}
