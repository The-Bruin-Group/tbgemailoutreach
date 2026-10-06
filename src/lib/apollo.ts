import 'server-only'
import { env } from './env'
import { HttpError } from './http'

const BASE = 'https://api.apollo.io/api/v1'

type Params = Record<string, string | number | boolean | string[] | undefined>

/** Apollo takes filters as query params, with `[]` on array keys. */
function toQuery(params: Params): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue
    if (Array.isArray(value)) value.forEach((v) => q.append(`${key}[]`, v))
    else q.append(key, String(value))
  }
  return q.toString()
}

async function call<T>(path: string, params: Params): Promise<T> {
  const res = await fetch(`${BASE}${path}?${toQuery(params)}`, {
    method: 'POST',
    headers: {
      'x-api-key': env.apolloApiKey(),
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
      accept: 'application/json',
    },
    cache: 'no-store',
  })
  if (res.status === 429) throw new HttpError(429, 'Apollo rate limit hit — wait a minute and retry')
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, 'Apollo rejected the API key (it must be a master key on a paid plan)')
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    console.error('apollo error', path, res.status, text.slice(0, 500))
    throw new HttpError(502, `Apollo request failed (${res.status})`)
  }
  return (await res.json()) as T
}

/* ---------- Organization search (1 credit per page) ---------- */

export interface OrgSearchInput {
  keywords?: string[]
  locations?: string[]
  headcounts?: string[]
  name?: string
  page?: number
  perPage?: number
}

interface RawOrg {
  id?: string
  organization_id?: string
  name?: string
  primary_domain?: string
  website_url?: string
  linkedin_url?: string
  logo_url?: string
  industry?: string
  estimated_num_employees?: number
  city?: string
  state?: string
  country?: string
  short_description?: string
}

export interface ApolloOrg {
  apollo_org_id: string
  name: string
  domain: string | null
  website_url: string | null
  linkedin_url: string | null
  logo_url: string | null
  industry: string | null
  employee_count: number | null
  location: string | null
  short_description: string | null
}

function mapOrg(o: RawOrg): ApolloOrg | null {
  const id = o.organization_id ?? o.id
  if (!id || !o.name) return null
  return {
    apollo_org_id: id,
    name: o.name,
    domain: o.primary_domain?.toLowerCase() ?? null,
    website_url: o.website_url ?? null,
    linkedin_url: o.linkedin_url ?? null,
    logo_url: o.logo_url ?? null,
    industry: o.industry ?? null,
    employee_count: o.estimated_num_employees ?? null,
    location: [o.city, o.state, o.country].filter(Boolean).join(', ') || null,
    short_description: o.short_description ?? null,
  }
}

export async function searchOrganizations(input: OrgSearchInput) {
  const data = await call<{
    organizations?: RawOrg[]
    accounts?: RawOrg[]
    pagination?: { page: number; per_page: number; total_entries: number; total_pages: number }
  }>('/mixed_companies/search', {
    q_organization_keyword_tags: input.keywords,
    organization_locations: input.locations,
    organization_num_employees_ranges: input.headcounts,
    q_organization_name: input.name,
    page: input.page ?? 1,
    per_page: input.perPage ?? 25,
  })
  const seen = new Set<string>()
  const orgs: ApolloOrg[] = []
  for (const raw of [...(data.accounts ?? []), ...(data.organizations ?? [])]) {
    const org = mapOrg(raw)
    if (org && !seen.has(org.apollo_org_id)) {
      seen.add(org.apollo_org_id)
      orgs.push(org)
    }
  }
  return { orgs, pagination: data.pagination ?? null }
}

/* ---------- People search (0 credits, no emails) ---------- */

export interface PeopleSearchInput {
  domain?: string | null
  apolloOrgId?: string | null
  titles?: string[]
  seniorities?: string[]
  page?: number
}

interface RawPerson {
  id: string
  first_name?: string
  last_name?: string
  last_name_obfuscated?: string
  title?: string
  has_email?: boolean
}

export async function searchPeople(input: PeopleSearchInput) {
  const data = await call<{ people?: RawPerson[]; total_entries?: number }>('/mixed_people/api_search', {
    q_organization_domains_list: input.domain ? [input.domain] : undefined,
    organization_ids: !input.domain && input.apolloOrgId ? [input.apolloOrgId] : undefined,
    person_titles: input.titles,
    person_seniorities: input.seniorities,
    page: input.page ?? 1,
    per_page: 25,
  })
  return {
    people: (data.people ?? []).map((p) => ({
      apollo_person_id: p.id,
      first_name: p.first_name ?? null,
      last_name: p.last_name ?? p.last_name_obfuscated ?? null,
      title: p.title ?? null,
      has_email: p.has_email ?? true,
    })),
    total: data.total_entries ?? 0,
  }
}

/* ---------- People enrichment (1 credit when an email is found) ---------- */

export async function revealPerson(apolloPersonId: string) {
  const data = await call<{
    person?: {
      id: string
      first_name?: string
      last_name?: string
      title?: string
      email?: string | null
      email_status?: string | null
      linkedin_url?: string | null
    } | null
  }>('/people/match', { id: apolloPersonId, reveal_personal_emails: false, reveal_phone_number: false })
  const p = data.person
  if (!p) return null
  return {
    first_name: p.first_name ?? null,
    last_name: p.last_name ?? null,
    title: p.title ?? null,
    email: p.email && !p.email.includes('email_not_unlocked') ? p.email.toLowerCase() : null,
    email_status: p.email_status ?? null,
    linkedin_url: p.linkedin_url ?? null,
  }
}
