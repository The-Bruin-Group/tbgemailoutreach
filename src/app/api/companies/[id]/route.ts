import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, forbidden, MEMBER_SUMMARY, must, route } from '@/lib/http'
import { assertCanWork, COMPANY_SELECT, loadCompany, logActivity } from '@/lib/pipeline'
import { REPLY_SENTIMENTS, STAGES, type Activity, type Company, type Contact } from '@/lib/types'

type P = { id: string }

/** GET /api/companies/:id — company with its contacts and full timeline. */
export const GET = route<P>(async ({ params }) => {
  const company = await loadCompany(params.id)
  const [contacts, activities] = await Promise.all([
    db().from('contacts').select('*').eq('company_id', company.id).order('created_at'),
    db()
      .from('activities')
      .select(`*, actor:members!activities_actor_id_fkey(${MEMBER_SUMMARY})`)
      .eq('company_id', company.id)
      .order('created_at', { ascending: false })
      .limit(200),
  ])
  return {
    company,
    contacts: must(contacts) as Contact[],
    activities: must(activities) as unknown as Activity[],
  }
})

const Patch = z.object({
  stage: z.enum(STAGES).optional(),
  owner_id: z.string().uuid().nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  next_step: z.string().max(500).nullable().optional(),
  next_step_at: z.string().date().nullable().optional(),
  reply_sentiment: z.enum(REPLY_SENTIMENTS).nullable().optional(),
  note: z.string().max(2000).optional(), // optional reason attached to a stage change
})

/**
 * PATCH /api/companies/:id — move stage, set next step, edit notes, or reassign.
 * Owner or admin only. Claiming an unowned company is allowed for anyone;
 * handing a company to someone else is admin-only.
 */
export const PATCH = route<P>(async ({ req, member, params }) => {
  const input = await body(req, Patch)
  const company = await loadCompany(params.id)
  assertCanWork(member, company)

  const { note, ...patch } = input
  if (patch.owner_id !== undefined && patch.owner_id !== company.owner_id) {
    const claimingSelf = patch.owner_id === member.id && !company.owner_id
    if (member.role !== 'admin' && !claimingSelf) throw forbidden('only admins can reassign companies')
  }

  const updated = must(
    await db().from('companies').update(patch).eq('id', company.id).select(COMPANY_SELECT).single<Company>(),
  )

  if (patch.stage && patch.stage !== company.stage) {
    await logActivity({
      company_id: company.id,
      actor_id: member.id,
      type: 'stage_change',
      from_stage: company.stage,
      to_stage: patch.stage,
      body: note ?? null,
    })
  }
  if (patch.owner_id !== undefined && patch.owner_id !== company.owner_id) {
    await logActivity({
      company_id: company.id,
      actor_id: member.id,
      type: 'reassigned',
      body: updated.owner?.name ?? updated.owner?.email ?? 'Unassigned',
    })
  }
  return { company: updated }
})

/**
 * DELETE /api/companies/:id — remove a company from the pipeline (owner or admin).
 * Its contacts and timeline go with it, so any emails logged on it stop counting toward
 * the sender's numbers; the sent-email records themselves are kept (company unlinked) so
 * daily send limits still hold.
 */
export const DELETE = route<P>(async ({ member, params }) => {
  const company = await loadCompany(params.id)
  if (member.role !== 'admin' && company.owner_id !== member.id) {
    throw forbidden(company.owner_id ? 'only the owner or an admin can delete this company' : 'only an admin can delete an unassigned company')
  }
  must(await db().from('companies').delete().eq('id', company.id))
  return { ok: true }
})
