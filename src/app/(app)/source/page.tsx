'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { HEADCOUNT_RANGES, type ApolloOrgResult, type Company, type MemberSummary } from '@/lib/types'
import { TagInput } from '@/components/TagInput'
import { useMember } from '@/components/Shell'
import { CreditsLine, useCredits } from '@/components/Credits'
import { Avatar, Button, Card, Chip, CompanyLogo, displayName, EmptyState, Input, Label, PageHeader, Spinner } from '@/components/ui'

interface Filters {
  keywords: string[]
  locations: string[]
  headcounts: string[]
  name: string
}
const EMPTY: Filters = { keywords: [], locations: [], headcounts: [], name: '' }
const STORAGE_KEY = 'tbg-source-filters'

export default function SourcePage() {
  const me = useMember()
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [page, setPage] = useState(1)
  const [results, setResults] = useState<ApolloOrgResult[] | null>(null)
  const [total, setTotal] = useState<{ entries: number; pages: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  const [showManual, setShowManual] = useState(false)
  const { credits, refresh: refreshCredits } = useCredits()

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      // Restoring browser-only state after mount; reading it during render would break hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setFilters({ ...EMPTY, ...JSON.parse(saved) })
    } catch {}
  }, [])

  const hasFilters = filters.keywords.length + filters.locations.length + filters.headcounts.length > 0 || !!filters.name.trim()

  async function search(p = 1) {
    setLoading(true)
    setError('')
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filters))
    } catch {}
    try {
      const r = await api<{ results: ApolloOrgResult[]; pagination: { total_entries: number; total_pages: number } | null }>(
        '/api/apollo/companies/search',
        { body: { ...filters, name: filters.name.trim() || undefined, page: p } },
      )
      setResults(r.results)
      setTotal(r.pagination ? { entries: r.pagination.total_entries, pages: r.pagination.total_pages } : null)
      setPage(p)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
      refreshCredits()
    }
  }

  async function add(org: ApolloOrgResult) {
    setAdding(org.apollo_org_id)
    try {
      const payload: Partial<ApolloOrgResult> = { ...org }
      delete payload.in_pipeline
      const { company } = await api<{ company: Company }>('/api/companies', { body: payload })
      markInPipeline(org.apollo_org_id, company.id, me)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const existing = e.data.existing as { id: string; owner: MemberSummary | null }
        markInPipeline(org.apollo_org_id, existing.id, existing.owner)
      } else setError((e as Error).message)
    } finally {
      setAdding(null)
    }
  }

  function markInPipeline(orgId: string, companyId: string, owner: MemberSummary | null) {
    setResults((rs) => rs?.map((r) => (r.apollo_org_id === orgId ? { ...r, in_pipeline: { company_id: companyId, owner } } : r)) ?? null)
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Find companies"
        sub="Search Apollo, add the good ones to your pipeline. Anything already claimed is marked so nobody doubles up."
        action={<Button onClick={() => setShowManual(true)}>Add a company manually</Button>}
      />

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <Card className="h-fit p-5 lg:sticky lg:top-8">
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault()
              search(1)
            }}
          >
            <div>
              <Label>Industry / keywords</Label>
              <TagInput
                value={filters.keywords}
                onChange={(keywords) => setFilters((f) => ({ ...f, keywords }))}
                placeholder="e.g. fintech, nonprofit"
                suggestions={['consulting', 'fintech', 'healthcare', 'saas', 'consumer goods', 'nonprofit', 'e-commerce', 'climate']}
              />
            </div>
            <div>
              <Label>HQ location</Label>
              <TagInput
                value={filters.locations}
                onChange={(locations) => setFilters((f) => ({ ...f, locations }))}
                placeholder="City, state or country"
                suggestions={['Los Angeles, California', 'California', 'New York', 'United States']}
              />
            </div>
            <div>
              <Label>Headcount</Label>
              <div className="flex flex-wrap gap-1.5">
                {HEADCOUNT_RANGES.map((r) => (
                  <Chip
                    key={r.value}
                    active={filters.headcounts.includes(r.value)}
                    onClick={() =>
                      setFilters((f) => ({
                        ...f,
                        headcounts: f.headcounts.includes(r.value) ? f.headcounts.filter((h) => h !== r.value) : [...f.headcounts, r.value],
                      }))
                    }
                  >
                    {r.label}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>Company name</Label>
              <Input value={filters.name} onChange={(e) => setFilters((f) => ({ ...f, name: e.target.value }))} placeholder="Optional" />
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <Button type="submit" variant="primary" className="w-full" loading={loading} disabled={!hasFilters || credits?.available === 0}>
                Search Apollo
              </Button>
              <p className="text-center text-[12px] text-slate-400">Each page of up to 100 companies uses 1 credit.</p>
              <CreditsLine credits={credits} className="text-center" />
              {hasFilters && (
                <button type="button" onClick={() => setFilters(EMPTY)} className="w-full text-[13px] text-slate-500 hover:text-slate-700">
                  Clear filters
                </button>
              )}
            </div>
          </form>
        </Card>

        <div>
          {error && <p className="mb-4 rounded-md bg-danger-bg px-4 py-3 text-danger-fg">{error}</p>}
          {loading && !results ? (
            <Card className="flex justify-center py-16 text-slate-400"><Spinner /></Card>
          ) : !results ? (
            <Card>
              <EmptyState title="Start with an industry and a location" body="Pick a couple of filters on the left. Small and mid-size companies near LA tend to respond best." />
            </Card>
          ) : results.length === 0 ? (
            <Card>
              <EmptyState title="No matches" body="Try fewer keywords or a broader location." />
            </Card>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between text-[13px] text-slate-500">
                <span className="tabular">{total ? `${total.entries.toLocaleString()} companies · page ${page} of ${total.pages.toLocaleString()}` : `${results.length} results`}</span>
                <div className="flex gap-2">
                  <Button size="sm" disabled={page <= 1 || loading || credits?.available === 0} onClick={() => search(page - 1)} title="Uses 1 credit">Previous</Button>
                  <Button size="sm" disabled={(total ? page >= total.pages : true) || loading || credits?.available === 0} onClick={() => search(page + 1)} title="Uses 1 credit">Next page · 1 credit</Button>
                </div>
              </div>
              <Card className={loading ? 'opacity-60' : ''}>
                <ul className="divide-y divide-slate-100">
                  {results.map((org) => (
                    <OrgRow key={org.apollo_org_id} org={org} adding={adding === org.apollo_org_id} onAdd={() => add(org)} meId={me.id} />
                  ))}
                </ul>
              </Card>
            </>
          )}
        </div>
      </div>

      {showManual && <ManualAdd onClose={() => setShowManual(false)} />}
    </div>
  )
}

function OrgRow({ org, adding, onAdd, meId }: { org: ApolloOrgResult; adding: boolean; onAdd: () => void; meId: string }) {
  const claimed = org.in_pipeline
  return (
    <li className="flex items-start gap-4 px-5 py-4">
      <CompanyLogo name={org.name} logo={org.logo_url} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="font-semibold text-slate-800">{org.name}</p>
          {org.domain && (
            <a href={org.website_url ?? `https://${org.domain}`} target="_blank" rel="noreferrer" className="text-[13px] text-bruin-600 hover:underline">
              {org.domain}
            </a>
          )}
          {org.linkedin_url && (
            <a href={org.linkedin_url} target="_blank" rel="noreferrer" className="text-[13px] text-slate-400 hover:text-bruin-600">
              LinkedIn
            </a>
          )}
        </div>
        <p className="mt-0.5 text-[13px] text-slate-500">
          {[org.industry, org.employee_count ? `${org.employee_count.toLocaleString()} employees` : null, org.location].filter(Boolean).join(' · ')}
        </p>
        {org.short_description && <p className="mt-1.5 line-clamp-2 text-[13px] text-slate-600">{org.short_description}</p>}
      </div>
      <div className="shrink-0">
        {claimed ? (
          <Link href={`/companies/${claimed.company_id}`} className="flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-[13px] text-slate-600 hover:bg-slate-50">
            <Avatar member={claimed.owner} size={20} />
            {claimed.owner?.id === meId ? 'In your pipeline' : `${displayName(claimed.owner)}'s`}
          </Link>
        ) : (
          <Button size="sm" variant="primary" loading={adding} onClick={onAdd}>
            + Add to pipeline
          </Button>
        )}
      </div>
    </li>
  )
}

function ManualAdd({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { company } = await api<{ company: Company }>('/api/companies', {
        body: { name, domain: domain || null, notes: notes || null },
      })
      router.push(`/companies/${company.id}`)
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const existing = err.data.existing as { id: string; owner: MemberSummary | null }
        setError(`Already in the pipeline (${displayName(existing.owner)}'s).`)
      } else setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" onClick={onClose}>
      <Card className="w-full max-w-md p-6">
        <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-bruin-900">Add a company</h2>
          <div>
            <Label>Name</Label>
            <Input autoFocus required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label hint="used to catch duplicates and find people">Website domain</Label>
            <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="acme.com" />
          </div>
          <div>
            <Label>How you found them</Label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-bruin-500 focus:outline-none" placeholder="Referral from…, met at…" />
          </div>
          {error && <p className="text-[13px] text-danger-fg">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Add to my pipeline</Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
