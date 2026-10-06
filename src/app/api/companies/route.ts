import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, HttpError, MEMBER_SUMMARY, must, route } from '@/lib/http'
import { COMPANY_SELECT, logActivity } from '@/lib/pipeline'
import { STAGES, type Company } from '@/lib/types'

/**
 * GET /api/companies?owner=me|all|<memberId>&stage=<stage>&q=<text>
 * The whole committee can see every company (so nobody double-sources); filtering is a view.
 */
export const GET = route(async ({ req, member }) => {
  const url = new URL(req.url)
  const owner = url.searchParams.get('owner') ?? 'all'
  const stage = url.searchParams.get('stage')
  const q = url.searchParams.get('q')?.trim()

  let query = db().from('companies').select(COMPANY_SELECT).order('updated_at', { ascending: false }).limit(500)
  if (owner === 'me') query = query.eq('owner_id', member.id)
  else if (owner === 'unowned') query = query.is('owner_id', null)
  else if (owner !== 'all') query = query.eq('owner_id', owner)
  if (stage && (STAGES as readonly string[]).includes(stage)) query = query.eq('stage', stage)
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,()]/g, '')}%,domain.ilike.%${q.replace(/[%,()]/g, '')}%`)

  return { companies: must(await query) as unknown as Company[] }
})

const Create = z.object({
  apollo_org_id: z.string().min(1).nullish(),
  name: z.string().trim().min(1).max(200),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((d) => d.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
    .nullish(),
  website_url: z.string().url().nullish(),
  linkedin_url: z.string().url().nullish(),
  logo_url: z.string().url().nullish(),
  industry: z.string().max(200).nullish(),
  employee_count: z.number().int().nonnegative().nullish(),
  location: z.string().max(200).nullish(),
  short_description: z.string().max(2000).nullish(),
  notes: z.string().max(5000).nullish(),
})

/**
 * POST /api/companies — add a company to the pipeline, owned by and credited to the caller.
 * 409 with the existing company (and its owner) if anyone already has it.
 */
export const POST = route(async ({ req, member }) => {
  const input = await body(req, Create)

  const dupeFilters: string[] = []
  if (input.apollo_org_id) dupeFilters.push(`apollo_org_id.eq."${input.apollo_org_id}"`)
  if (input.domain) dupeFilters.push(`domain.eq."${input.domain}"`)
  if (dupeFilters.length) {
    const { data: dupe } = await db()
      .from('companies')
      .select(`id, name, owner:members!companies_owner_id_fkey(${MEMBER_SUMMARY})`)
      .or(dupeFilters.join(','))
      .limit(1)
      .maybeSingle()
    if (dupe) throw new HttpError(409, 'already in the pipeline', { existing: dupe })
  }

  const company = must(
    await db()
      .from('companies')
      .insert({ ...input, domain: input.domain || null, owner_id: member.id, sourced_by: member.id })
      .select(COMPANY_SELECT)
      .single<Company>(),
  )
  await logActivity({ company_id: company.id, actor_id: member.id, type: 'sourced', to_stage: 'sourced' })
  return Response.json({ company }, { status: 201 })
})
