import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, MEMBER_SUMMARY, route } from '@/lib/http'
import { assertCanWork, loadCompany, recordTouch } from '@/lib/pipeline'
import { TOUCH_TYPES } from '@/lib/types'

const Input = z.object({
  type: z.enum(TOUCH_TYPES),
  contact_id: z.string().uuid().nullish(),
  body: z.string().trim().max(5000).nullish(),
})

/**
 * POST /api/companies/:id/activities — log an outreach touch (email, LinkedIn, call,
 * meeting, note). Outreach auto-advances the stage when the company is behind
 * (a first email moves Sourced → Contacted), so members never have to log twice.
 */
export const POST = route<{ id: string }>(async ({ req, member, params }) => {
  const input = await body(req, Input)
  const company = await loadCompany(params.id)
  assertCanWork(member, company)

  const updated = await recordTouch(member, company, {
    type: input.type,
    contact_id: input.contact_id ?? null,
    body: input.body ?? null,
  })

  const { data: activities } = await db()
    .from('activities')
    .select(`*, actor:members!activities_actor_id_fkey(${MEMBER_SUMMARY})`)
    .eq('company_id', company.id)
    .order('created_at', { ascending: false })
    .limit(200)
  return { company: updated, activities }
})
