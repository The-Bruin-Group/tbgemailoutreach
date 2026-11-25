import 'server-only'
import { randomBytes } from 'node:crypto'
import { db } from './supabase/admin'
import { decrypt, encrypt } from './crypto'
import { env } from './env'
import { HttpError, must } from './http'
import { startOfDay } from './time'

/** Short-lived cookie holding the OAuth `state`, checked on the callback (CSRF). */
export const STATE_COOKIE = 'gmail_oauth_state'

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'
const SCOPES = ['openid', 'email', GMAIL_SEND_SCOPE]

/**
 * Each member's daily cap on emails sent through the app is members.daily_email_limit
 * (default 50, admin-editable). Gmail itself allows ~500/day for regular accounts, so the
 * setting is capped below that; bursts of cold email from a new sender also get accounts
 * flagged, which is why the default is low.
 */
export const GMAIL_DAILY_LIMIT_MAX = 400

export interface GmailConnection {
  member_id: string
  email: string
  refresh_token_enc: string
  access_token_enc: string | null
  access_token_expires_at: string | null
  status: 'active' | 'expired'
  connected_at: string
}

/* ---------- OAuth ---------- */

export function authUrl(opts: { redirectUri: string; state: string; loginHint?: string }) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  u.search = new URLSearchParams({
    client_id: env.googleClientId(),
    redirect_uri: opts.redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // we need a refresh token to send later without the member present
    prompt: 'consent select_account', // always re-issue a refresh token, and let them pick which Gmail
    state: opts.state,
    ...(opts.loginHint ? { login_hint: opts.loginHint } : {}),
  }).toString()
  return u.toString()
}

interface TokenResponse {
  access_token: string
  expires_in: number
  refresh_token?: string
  scope?: string
  id_token?: string
  error?: string
  error_description?: string
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.googleClientId(), client_secret: env.googleClientSecret(), ...params }),
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as TokenResponse
  if (!res.ok) {
    const err = new Error(`google token error: ${data.error ?? res.status} ${data.error_description ?? ''}`.trim())
    ;(err as Error & { code?: string }).code = data.error
    throw err
  }
  return data
}

/** Trade the callback's code for tokens; returns the Gmail address that was connected. */
export async function exchangeCode(code: string, redirectUri: string) {
  const t = await tokenRequest({ code, redirect_uri: redirectUri, grant_type: 'authorization_code' })
  // Google lets people untick individual permissions on the consent screen.
  if (!t.scope?.split(' ').includes(GMAIL_SEND_SCOPE)) throw new HttpError(400, 'missing_send_scope')
  if (!t.refresh_token) throw new HttpError(400, 'no_refresh_token')
  // The id_token came straight from Google's token endpoint over TLS, so its claims can be read as-is.
  const claims = JSON.parse(Buffer.from((t.id_token ?? '').split('.')[1] ?? '', 'base64url').toString() || '{}') as {
    email?: string
    email_verified?: boolean
  }
  if (!claims.email) throw new HttpError(400, 'no_email')
  return {
    email: claims.email.toLowerCase(),
    refreshToken: t.refresh_token,
    accessToken: t.access_token,
    expiresAt: new Date(Date.now() + (t.expires_in - 60) * 1000),
  }
}

export async function saveConnection(memberId: string, c: Awaited<ReturnType<typeof exchangeCode>>) {
  must(
    await db()
      .from('gmail_connections')
      .upsert({
        member_id: memberId,
        email: c.email,
        refresh_token_enc: encrypt(c.refreshToken),
        access_token_enc: encrypt(c.accessToken),
        access_token_expires_at: c.expiresAt.toISOString(),
        status: 'active',
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
  )
}

export async function getConnection(memberId: string): Promise<GmailConnection | null> {
  return must(await db().from('gmail_connections').select('*').eq('member_id', memberId).maybeSingle<GmailConnection>())
}

export async function disconnect(memberId: string) {
  const conn = await getConnection(memberId)
  if (!conn) return
  // Best effort: revoke at Google so the app's access really ends, then forget the tokens.
  try {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: decrypt(conn.refresh_token_enc) }),
    })
  } catch (e) {
    console.error('gmail revoke failed', (e as Error).message)
  }
  must(await db().from('gmail_connections').delete().eq('member_id', memberId))
}

const reconnect = () =>
  new HttpError(409, 'Your Gmail connection has expired. Reconnect Gmail to keep sending.', { gmail: 'expired' })

/** A usable access token for the member's Gmail, refreshing (and saving) it when needed. */
async function accessToken(conn: GmailConnection): Promise<string> {
  if (conn.status === 'expired') throw reconnect()
  if (conn.access_token_enc && conn.access_token_expires_at && Date.parse(conn.access_token_expires_at) > Date.now()) {
    return decrypt(conn.access_token_enc)
  }
  try {
    const t = await tokenRequest({ refresh_token: decrypt(conn.refresh_token_enc), grant_type: 'refresh_token' })
    await db()
      .from('gmail_connections')
      .update({
        access_token_enc: encrypt(t.access_token),
        access_token_expires_at: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('member_id', conn.member_id)
    return t.access_token
  } catch (e) {
    if ((e as { code?: string }).code === 'invalid_grant') {
      await db().from('gmail_connections').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('member_id', conn.member_id)
      throw reconnect()
    }
    throw e
  }
}

/* ---------- Sending ---------- */

/** RFC 2047 encoded-word for headers that aren't plain ASCII. */
function headerText(s: string) {
  const oneLine = s.replace(/[\r\n]+/g, ' ').trim()
  return /^[\x20-\x7e]*$/.test(oneLine) ? oneLine : `=?UTF-8?B?${Buffer.from(oneLine, 'utf8').toString('base64')}?=`
}

export interface Attachment {
  filename: string
  contentType: string
  bytes: Buffer
}

export interface OutgoingMessage {
  to: string
  subject: string
  body: string
  attachments?: Attachment[]
}

const b64lines = (buf: Buffer) => buf.toString('base64').replace(/.{76}/g, '$&\r\n')

/** Quoted MIME parameter value (RFC 2231 for non-ASCII names). */
function mimeParam(name: string, value: string) {
  const clean = value.replace(/[\r\n"\\]/g, '')
  return /^[\x20-\x7e]*$/.test(clean) ? `${name}="${clean}"` : `${name}*=UTF-8''${encodeURIComponent(clean)}`
}

/**
 * An RFC 2822 message: plain text, plus multipart/mixed when there are attachments.
 * Returned as raw bytes for Gmail's upload endpoint.
 */
export function buildMime(msg: OutgoingMessage): Buffer {
  if (/[\r\n,;<>]/.test(msg.to)) throw new HttpError(400, 'invalid recipient address')
  const text = b64lines(Buffer.from(msg.body.replace(/\r?\n/g, '\r\n'), 'utf8'))
  const headers = [`To: ${msg.to}`, `Subject: ${headerText(msg.subject)}`, 'MIME-Version: 1.0']
  const files = msg.attachments ?? []

  if (!files.length) {
    return Buffer.from(
      [...headers, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', text].join('\r\n'),
      'utf8',
    )
  }

  const boundary = `tbg_${randomBytes(12).toString('hex')}`
  const parts = [
    [...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`].join('\r\n'),
    ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', text].join('\r\n'),
    ...files.map((f) =>
      [
        `--${boundary}`,
        `Content-Type: ${f.contentType}; ${mimeParam('name', f.filename)}`,
        `Content-Disposition: attachment; ${mimeParam('filename', f.filename)}`,
        'Content-Transfer-Encoding: base64',
        '',
        b64lines(f.bytes),
      ].join('\r\n'),
    ),
    `--${boundary}--`,
    '',
  ]
  return Buffer.from(parts.join('\r\n'), 'utf8')
}

export async function sendEmail(conn: GmailConnection, msg: OutgoingMessage) {
  const token = await accessToken(conn)
  // The upload endpoint takes the raw message (up to 35 MB), so attachments aren't squeezed into JSON.
  const res = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'message/rfc822' },
    body: new Uint8Array(buildMime(msg)),
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as { id?: string; threadId?: string; error?: { message?: string; status?: string } }
  if (res.status === 401) {
    // Access token revoked out from under us (e.g. removed in Google account settings).
    await db().from('gmail_connections').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('member_id', conn.member_id)
    throw reconnect()
  }
  if (res.status === 403 && data.error?.message?.toLowerCase().includes('gmail api has not been used')) {
    throw new HttpError(502, 'The Gmail API is not enabled in the Google Cloud project. Ask an admin to enable it.')
  }
  if (res.status === 413) throw new HttpError(502, 'Gmail says the email is too large. Ask an admin to upload a smaller portfolio.')
  if (res.status === 429) throw new HttpError(429, 'Gmail is rate-limiting this account. Wait a few minutes and try again.')
  if (!res.ok || !data.id) {
    console.error('gmail send failed', res.status, data.error)
    throw new HttpError(502, `Gmail refused the email: ${data.error?.message ?? res.status}`)
  }
  return { messageId: data.id, threadId: data.threadId ?? null }
}

export async function sentToday(memberId: string): Promise<number> {
  const { count } = await db()
    .from('outbound_emails')
    .select('id', { count: 'exact', head: true })
    .eq('member_id', memberId)
    .in('status', ['sent', 'sending'])
    .gte('created_at', startOfDay().toISOString())
  return count ?? 0
}
