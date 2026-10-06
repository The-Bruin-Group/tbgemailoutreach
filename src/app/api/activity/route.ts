import { db } from '@/lib/supabase/admin'
import { MEMBER_SUMMARY, must, route } from '@/lib/http'
import type { Activity } from '@/lib/types'

/** GET /api/activity?actor=<memberId>&limit=50 — committee-wide activity feed. */
export const GET = route(async ({ req }) => {
  const url = new URL(req.url)
  const actor = url.searchParams.get('actor')
  const limit = Math.min(Number(url.searchParams.get('limit')) || 50, 200)

  let q = db()
    .from('activities')
    .select(`*, actor:members!activities_actor_id_fkey(${MEMBER_SUMMARY}), company:companies(id, name)`)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (actor) q = q.eq('actor_id', actor)
  return { activities: must(await q) as unknown as Activity[] }
})
