import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, MEMBER_SUMMARY, must, route } from '@/lib/http'
import { assertCanWork, COMPANY_SELECT, loadCompany, logActivity, stageAfterTouch } from '@/lib/pipeline'
import { TOUCH_TYPES, type Company } from '@/lib/types'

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

  await logActivity({
    company_id: company.id,
    actor_id: member.id,
    type: input.type,
    contact_id: input.contact_id ?? null,
    body: input.body ?? null,
  })

  let updated: Company = company
  const next = stageAfterTouch(company.stage, input.type)
  if (next) {
    updated = must(
      await db().from('companies').update({ stage: next }).eq('id', company.id).select(COMPANY_SELECT).single<Company>(),
    )
    await logActivity({
      company_id: company.id,
      actor_id: member.id,
      type: 'stage_change',
      from_stage: company.stage,
      to_stage: next,
    })
  } else {
    await db().from('companies').update({ updated_at: new Date().toISOString() }).eq('id', company.id)
  }

  const { data: activities } = await db()
    .from('activities')
    .select(`*, actor:members!activities_actor_id_fkey(${MEMBER_SUMMARY})`)
    .eq('company_id', company.id)
    .order('created_at', { ascending: false })
    .limit(200)
  return { company: updated, activities }
})
