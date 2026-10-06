import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { badRequest, body, route } from '@/lib/http'
import { searchPeople } from '@/lib/apollo'
import { loadCompany } from '@/lib/pipeline'
import type { ApolloPersonResult } from '@/lib/types'

const Input = z.object({
  company_id: z.string().uuid(),
  titles: z.array(z.string().trim().min(1)).max(20).default([]),
  seniorities: z.array(z.string()).max(10).default([]),
  page: z.number().int().min(1).max(100).default(1),
})

/**
 * POST /api/apollo/people/search — decision-makers at a pipeline company.
 * Free (0 credits); names and titles only. Emails cost a reveal.
 */
export const POST = route(async ({ req }) => {
  const input = await body(req, Input)
  const company = await loadCompany(input.company_id)
  if (!company.domain && !company.apollo_org_id) throw badRequest('company has no domain to search by')

  const { people, total } = await searchPeople({
    domain: company.domain,
    apolloOrgId: company.apollo_org_id,
    titles: input.titles,
    seniorities: input.seniorities,
    page: input.page,
  })

  const { data: saved } = await db()
    .from('contacts')
    .select('id, apollo_person_id')
    .eq('company_id', company.id)
    .not('apollo_person_id', 'is', null)
  const savedBy = new Map((saved ?? []).map((c) => [c.apollo_person_id as string, c.id as string]))

  const results: ApolloPersonResult[] = people.map((p) => ({ ...p, saved_contact_id: savedBy.get(p.apollo_person_id) ?? null }))
  return { results, total }
})
