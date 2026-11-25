import { route } from '@/lib/http'
import { disconnect, getConnection, GMAIL_DAILY_LIMIT, sentToday } from '@/lib/gmail'

/** GET /api/gmail — the caller's Gmail connection and how many emails they can still send today. */
export const GET = route(async ({ member }) => {
  const [conn, sent] = await Promise.all([getConnection(member.id), sentToday(member.id)])
  return {
    connection: conn ? { email: conn.email, status: conn.status, connected_at: conn.connected_at } : null,
    sent_today: sent,
    daily_limit: GMAIL_DAILY_LIMIT,
  }
})

/** DELETE /api/gmail — disconnect: revoke the app's access at Google and delete the tokens. */
export const DELETE = route(async ({ member }) => {
  await disconnect(member.id)
  return { ok: true }
})
