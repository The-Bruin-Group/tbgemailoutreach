import { NextResponse } from 'next/server'
import { createAuthClient } from '@/lib/supabase/server'

/** Google OAuth lands here (via Supabase) with a one-time code to trade for a session cookie. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const code = url.searchParams.get('code')
  const next = url.searchParams.get('next')
  const dest = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'

  if (code) {
    const supabase = await createAuthClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(new URL(dest, url.origin))
  }
  return NextResponse.redirect(new URL('/login?error=auth', url.origin))
}
