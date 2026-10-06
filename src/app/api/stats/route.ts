import { db } from '@/lib/supabase/admin'
import { MEMBER_SUMMARY, must, route } from '@/lib/http'
import { resolveRange } from '@/lib/time'
import { STAGES, type MemberStats, type Stage, type StatsResponse } from '@/lib/types'

const STALE_DAYS = 5
const OUTREACH = new Set(['email_sent', 'linkedin', 'call'])

/**
 * GET /api/stats?range=week|last_week|30d|all&followups=me|all
 * Per-member output for the range (the committee scoreboard), the live pipeline funnel,
 * and the follow-ups that need attention.
 */
export const GET = route(async ({ req, member }) => {
  const url = new URL(req.url)
  const range = resolveRange(url.searchParams.get('range'))
  const followupScope = url.searchParams.get('followups') === 'all' ? 'all' : 'me'

  const [membersRes, activitiesRes, usageRes, stagesRes, followRes] = await Promise.all([
    db()
      .from('members')
      .select(`${MEMBER_SUMMARY}, weekly_goal_sourced, weekly_goal_contacted`)
      .eq('is_active', true)
      .order('name'),
    db()
      .from('activities')
      .select('actor_id, company_id, type, to_stage, created_at')
      .gte('created_at', range.from.toISOString())
      .lte('created_at', range.to.toISOString())
      .limit(20000),
    db()
      .from('apollo_usage')
      .select('actor_id')
      .eq('kind', 'person_reveal')
      .gte('created_at', range.from.toISOString())
      .lte('created_at', range.to.toISOString())
      .limit(20000),
    db().from('companies').select('stage').limit(20000),
    (() => {
      let q = db()
        .from('companies')
        .select(`id, name, stage, next_step, next_step_at, stage_changed_at, owner:members!companies_owner_id_fkey(${MEMBER_SUMMARY})`)
        .not('stage', 'in', '(won,lost)')
        .or(
          `next_step_at.lte.${new Date().toISOString().slice(0, 10)},and(stage.eq.contacted,stage_changed_at.lt.${new Date(
            Date.now() - STALE_DAYS * 86_400_000,
          ).toISOString()})`,
        )
        .order('next_step_at', { ascending: true, nullsFirst: false })
        .limit(50)
      if (followupScope === 'me') q = q.eq('owner_id', member.id)
      return q
    })(),
  ])

  type Bucket = Omit<MemberStats, 'member'> & { _contacted: Set<string>; _meetings: Set<string> }
  const buckets = new Map<string, Bucket>()
  const bucket = (id: string) => {
    let b = buckets.get(id)
    if (!b) {
      b = { sourced: 0, contacted: 0, replied: 0, meetings: 0, won: 0, reveals: 0, last_active_at: null, _contacted: new Set(), _meetings: new Set() }
      buckets.set(id, b)
    }
    return b
  }

  for (const a of must(activitiesRes) as { actor_id: string | null; company_id: string | null; type: string; to_stage: Stage | null; created_at: string }[]) {
    if (!a.actor_id) continue
    const b = bucket(a.actor_id)
    if (!b.last_active_at || a.created_at > b.last_active_at) b.last_active_at = a.created_at
    const key = a.company_id ?? a.created_at
    if (a.type === 'sourced') b.sourced++
    else if (OUTREACH.has(a.type)) b._contacted.add(key)
    else if (a.type === 'meeting') b._meetings.add(key)
    else if (a.type === 'stage_change') {
      if (a.to_stage === 'replied') b.replied++
      if (a.to_stage === 'meeting') b._meetings.add(key)
      if (a.to_stage === 'won') b.won++
    }
  }
  for (const u of must(usageRes) as { actor_id: string | null }[]) if (u.actor_id) bucket(u.actor_id).reveals++

  const members: MemberStats[] = (
    must(membersRes) as unknown as (MemberStats['member'])[]
  ).map((m) => {
    const { _contacted, _meetings, ...b } = bucket(m.id)
    return { member: m, ...b, contacted: _contacted.size, meetings: _meetings.size }
  })
  members.sort((a, b) => b.sourced + b.contacted * 2 + b.meetings * 5 - (a.sourced + a.contacted * 2 + a.meetings * 5))

  const funnel = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>
  for (const c of must(stagesRes) as { stage: Stage }[]) funnel[c.stage]++

  const today = new Date().toISOString().slice(0, 10)
  const followups = (must(followRes) as unknown as StatsResponse['followups']).map((f) => ({
    ...f,
    reason: (f.next_step_at && f.next_step_at <= today ? 'due' : 'stale') as 'due' | 'stale',
  }))

  const response: StatsResponse = {
    range: { from: range.from.toISOString(), to: range.to.toISOString(), label: range.label },
    members,
    funnel,
    followups,
  }
  return response
})
