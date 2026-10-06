import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from '../env'

let client: SupabaseClient | null = null

/** Service-role client: the only database client. Call it only after the caller is authorized. */
export function db(): SupabaseClient {
  client ??= createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return client
}
