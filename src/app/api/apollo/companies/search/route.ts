import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { badRequest, body, MEMBER_SUMMARY, route } from '@/lib/http'
import { searchOrganizations } from '@/lib/apollo'
import { assertCredits, recordUsage } from '@/lib/credits'
import type { ApolloOrgResult, MemberSummary } from '@/lib/types'

const Input = z.object({
  keywords: z.array(z.string().trim().min(1)).max(10).default([]),
  locations: z.array(z.string().trim().min(1)).max(10).default([]),
  headcounts: z.array(z.string().regex(/^\d+,\d+$/)).max(10).default([]),
  name: z.string().trim().max(100).optional(),
  page: z.number().int().min(1).max(500).default(1),
})

const PER_PAGE = 100 // Apollo's max; a page costs 1 credit whatever its size, so fetch as much as we can.

/**
 * POST /api/apollo/companies/search — search Apollo for prospect companies.
 * Costs 1 Apollo credit per page, counted against the caller's weekly cap and the
 * committee's monthly limit (refused with 429 when either is used up). Each result is tagged
 * with whether it is already in our pipeline (and whose it is) so nobody double-sources.
 */
export const POST = route(async ({ req, member }) => {
  const input = await body(req, Input)
  if (!input.keywords.length && !input.locations.length && !input.headcounts.length && !input.name) {
    throw badRequest("add at least one filter")
  }
  await assertCredits(member, 1)
  const { orgs, pagination } = await searchOrganizations({ ...input, perPage: PER_PAGE })
  await recordUsage(member, 'org_search', 1, { ...input, results: orgs.length })

  const ids = orgs.map((o) => o.apollo_org_id)
  const domains = orgs.map((o) => o.domain).filter((d): d is string => !!d)
  const existing = new Map<string, { company_id: string; owner: MemberSummary | null }>()
  if (orgs.length) {
    const filters = [`apollo_org_id.in.(${ids.map((i) => `"${i}"`).join(',')})`]
    if (domains.length) filters.push(`domain.in.(${domains.map((d) => `"${d}"`).join(',')})`)
    const { data } = await db()
      .from('companies')
      .select(`id, apollo_org_id, domain, owner:members!companies_owner_id_fkey(${MEMBER_SUMMARY})`)
      .or(filters.join(','))
    for (const row of (data ?? []) as unknown as {
      id: string
      apollo_org_id: string | null
      domain: string | null
      owner: MemberSummary | null
    }[]) {
      const hit = { company_id: row.id, owner: row.owner }
      if (row.apollo_org_id) existing.set(`id:${row.apollo_org_id}`, hit)
      if (row.domain) existing.set(`d:${row.domain}`, hit)
    }
  }

  const results: ApolloOrgResult[] = orgs.map((o) => ({
    ...o,
    in_pipeline: existing.get(`id:${o.apollo_org_id}`) ?? (o.domain ? existing.get(`d:${o.domain}`) : undefined) ?? null,
  }))
  return { results, pagination }
})
