import { db } from '@/lib/supabase/admin'
import { must, route } from '@/lib/http'
import { resolveRange } from '@/lib/time'

/** GET /api/admin/usage?range=week|last_week|30d|all — Apollo credits spent, per member. */
export const GET = route(
  async ({ req }) => {
    const range = resolveRange(new URL(req.url).searchParams.get('range'))
    const rows = must(
      await db()
        .from('apollo_usage')
        .select('actor_id, kind, credits')
        .gte('created_at', range.from.toISOString())
        .limit(50000),
    ) as { actor_id: string | null; kind: 'org_search' | 'person_reveal'; credits: number }[]

    const byMember: Record<string, { org_search: number; person_reveal: number; total: number }> = {}
    let total = 0
    for (const r of rows) {
      const key = r.actor_id ?? 'unknown'
      byMember[key] ??= { org_search: 0, person_reveal: 0, total: 0 }
      byMember[key][r.kind] += r.credits
      byMember[key].total += r.credits
      total += r.credits
    }
    return { range: range.label, total, byMember }
  },
  { admin: true },
)
