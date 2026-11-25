import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getSession } from '@/lib/auth'
import { HttpError } from '@/lib/http'
import { exchangeCode, saveConnection, STATE_COOKIE } from '@/lib/gmail'

function sameState(a: string | undefined, b: string | null) {
  if (!a || !b || a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

/** GET /api/gmail/callback — Google sends the member back here; store their Gmail tokens. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`/send?gmail=${result}`, url.origin))
    res.cookies.set(STATE_COOKIE, '', { path: '/api/gmail', maxAge: 0 })
    return res
  }

  const session = await getSession()
  if (session.status !== 'ok') return NextResponse.redirect(new URL('/login?next=/send', url.origin))

  const store = await cookies()
  if (!sameState(store.get(STATE_COOKIE)?.value, url.searchParams.get('state'))) return back('bad_state')
  if (url.searchParams.get('error')) return back(url.searchParams.get('error') === 'access_denied' ? 'denied' : 'error')
  const code = url.searchParams.get('code')
  if (!code) return back('error')

  try {
    const conn = await exchangeCode(code, `${url.origin}/api/gmail/callback`)
    await saveConnection(session.member.id, conn)
    return back('connected')
  } catch (e) {
    if (e instanceof HttpError) return back(e.message) // missing_send_scope | no_refresh_token | no_email
    console.error('gmail connect failed', (e as Error).message)
    return back('error')
  }
}
