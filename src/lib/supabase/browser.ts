import { createBrowserClient } from '@supabase/ssr'

/** Browser client for sign-in only. The browser has no access to app tables. */
export function createBrowserAuthClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
}
