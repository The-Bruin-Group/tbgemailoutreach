import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { authUrl, STATE_COOKIE } from '@/lib/gmail'

/** GET /api/gmail/connect — send the member to Google to let the app send mail as them. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const session = await getSession()
  if (session.status !== 'ok') return NextResponse.redirect(new URL('/login?next=/send', url.origin))

  const state = randomBytes(24).toString('base64url')
  const res = NextResponse.redirect(
    authUrl({ redirectUri: `${url.origin}/api/gmail/callback`, state, loginHint: session.member.email }),
  )
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: url.protocol === 'https:',
    sameSite: 'lax',
    path: '/api/gmail',
    maxAge: 600,
  })
  return res
}
