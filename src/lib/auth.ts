import 'server-only'
import { cache } from 'react'
import { createAuthClient } from './supabase/server'
import { db } from './supabase/admin'
import { env } from './env'
import type { Member } from './types'

export type Session =
  | { status: 'signed_out' }
  | { status: 'no_access'; email: string }
  | { status: 'ok'; member: Member }

const SEEN_INTERVAL_MS = 10 * 60 * 1000

/**
 * Who is calling, as the committee roster sees it. Google identity comes from the
 * Supabase session; access comes only from a `members` row an admin created (or an
 * ADMIN_EMAILS entry). Cached per request.
 */
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createAuthClient()
  const { data, error } = await supabase.auth.getUser()
  const user = data?.user
  if (error || !user?.email) return { status: 'signed_out' }

  const email = user.email.toLowerCase()
  const domain = email.split('@')[1]
  const allowed = env.allowedDomains()
  const isBootstrapAdmin = env.adminEmails().includes(email)
  if (allowed.length && !allowed.includes(domain) && !isBootstrapAdmin) {
    return { status: 'no_access', email }
  }

  const meta = user.user_metadata ?? {}
  const profile = {
    user_id: user.id,
    name: (meta.full_name as string) || (meta.name as string) || null,
    avatar_url: (meta.avatar_url as string) || (meta.picture as string) || null,
  }

  let { data: member } = await db().from('members').select('*').eq('user_id', user.id).maybeSingle<Member>()

  if (!member) {
    // First sign-in: bind the roster row the admin created for this email.
    const { data: invited } = await db().from('members').select('*').eq('email', email).maybeSingle<Member>()
    if (invited) {
      const { data: bound } = await db()
        .from('members')
        .update({ ...profile, name: invited.name ?? profile.name, last_seen_at: new Date().toISOString() })
        .eq('id', invited.id)
        .select('*')
        .single<Member>()
      member = bound
    } else if (isBootstrapAdmin) {
      const { data: created } = await db()
        .from('members')
        .insert({ ...profile, email, role: 'admin', last_seen_at: new Date().toISOString() })
        .select('*')
        .single<Member>()
      member = created
    }
  }

  if (!member || !member.is_active) return { status: 'no_access', email }

  if (!member.last_seen_at || Date.now() - Date.parse(member.last_seen_at) > SEEN_INTERVAL_MS) {
    const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() }
    if (!member.avatar_url && profile.avatar_url) patch.avatar_url = profile.avatar_url
    await db().from('members').update(patch).eq('id', member.id)
  }

  return { status: 'ok', member }
})
