'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { STAGES, STAGE_LABEL, type Activity, type Company, type Contact, type MemberSummary, type ReplySentiment, type Stage } from '@/lib/types'
import { useMember } from '@/components/Shell'
import { Avatar, Button, Card, CompanyLogo, cx, daysSince, displayName, Input, PageHeader, Segmented, Spinner, STAGE_DOT } from '@/components/ui'

type Scope = 'me' | 'all'

const SENTIMENT_STAGES: Stage[] = ['replied', 'meeting', 'proposal', 'won', 'lost']

export default function PipelinePage() {
  const me = useMember()
  const [scope, setScope] = useState<Scope>(me.role === 'admin' ? 'all' : 'me')
  const [ownerFilter, setOwnerFilter] = useState('')
  const [q, setQ] = useState('')
  const [showLost, setShowLost] = useState(false)
  const [companies, setCompanies] = useState<Company[] | null>(null)
  const [members, setMembers] = useState<MemberSummary[]>([])
  const [dragId, setDragId] = useState<string | null>(null)
  const [overStage, setOverStage] = useState<Stage | null>(null)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<Company | null>(null)

  const owner = scope === 'me' ? 'me' : ownerFilter || 'all'
  const load = useCallback(() => {
    api<{ companies: Company[] }>(`/api/companies?owner=${owner}`).then((r) => setCompanies(r.companies), (e) => setError(e.message))
  }, [owner])
  useEffect(load, [load])
  useEffect(() => {
    api<{ members: MemberSummary[] }>('/api/members').then((r) => setMembers(r.members), () => {})
  }, [])

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (companies ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.domain?.includes(needle))
  }, [companies, q])

  const columns = STAGES.filter((s) => s !== 'lost' || showLost)
  const canWork = (c: Company) => me.role === 'admin' || !c.owner_id || c.owner_id === me.id
  const canDelete = (c: Company) => me.role === 'admin' || c.owner_id === me.id

  async function move(id: string, stage: Stage) {
    const prev = companies
    const c = companies?.find((x) => x.id === id)
    if (!c || c.stage === stage) return
    setCompanies((cs) => cs?.map((x) => (x.id === id ? { ...x, stage, stage_changed_at: new Date().toISOString() } : x)) ?? null)
    try {
      await api(`/api/companies/${id}`, { method: 'PATCH', body: { stage } })
    } catch (e) {
      setCompanies(prev)
      setError((e as Error).message)
    }
  }

  async function setSentiment(id: string, reply_sentiment: ReplySentiment | null) {
    const prev = companies
    setCompanies((cs) => cs?.map((x) => (x.id === id ? { ...x, reply_sentiment } : x)) ?? null)
    try {
      await api(`/api/companies/${id}`, { method: 'PATCH', body: { reply_sentiment } })
    } catch (e) {
      setCompanies(prev)
      setError((e as Error).message)
    }
  }

  return (
    <div className="mx-auto max-w-[1600px]">
      <PageHeader
        title="Pipeline"
        sub="Drag a card to move it. Logging an email on a company moves it to Contacted for you."
        action={
          <Link href="/source">
            <Button variant="primary">Find companies</Button>
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented<Scope>
          value={scope}
          onChange={setScope}
          options={[
            { value: 'me', label: 'My companies' },
            { value: 'all', label: 'Everyone' },
          ]}
        />
        {scope === 'all' && (
          <select value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm">
            <option value="">All members</option>
            <option value="unowned">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {displayName(m)}
              </option>
            ))}
          </select>
        )}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies" className="max-w-60" />
        <label className="ml-auto flex items-center gap-2 text-[13px] text-slate-600">
          <input type="checkbox" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} className="accent-bruin-600" />
          Show closed-out
        </label>
      </div>

      {error && (
        <p className="mb-4 flex justify-between rounded-md bg-danger-bg px-4 py-3 text-danger-fg">
          {error}
          <button onClick={() => setError('')}>×</button>
        </p>
      )}

      {!companies ? (
        <div className="flex justify-center py-20 text-slate-400"><Spinner /></div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {columns.map((stage) => {
            const items = visible.filter((c) => c.stage === stage)
            return (
              <section
                key={stage}
                onDragOver={(e) => {
                  e.preventDefault()
                  setOverStage(stage)
                }}
                onDragLeave={() => setOverStage((s) => (s === stage ? null : s))}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragId) move(dragId, stage)
                  setDragId(null)
                  setOverStage(null)
                }}
                className={cx(
                  'flex max-h-[calc(100vh-220px)] w-72 shrink-0 flex-col rounded-lg border bg-slate-100/70 transition-colors',
                  overStage === stage && dragId ? 'border-bruin-400 bg-bruin-50' : 'border-transparent',
                )}
              >
                <header className="flex items-center gap-2 px-3 pt-3 pb-2">
                  <span className={cx('size-2 rounded-full', STAGE_DOT[stage])} />
                  <h2 className="text-[13px] font-semibold text-slate-700">{STAGE_LABEL[stage]}</h2>
                  <span className="ml-auto text-[12px] text-slate-500 tabular">{items.length}</span>
                </header>
                <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                  {items.map((c) => (
                    <CompanyCard
                      key={c.id}
                      c={c}
                      draggable={canWork(c)}
                      onDragStart={() => setDragId(c.id)}
                      onDragEnd={() => setDragId(null)}
                      dragging={dragId === c.id}
                      showOwner={scope === 'all'}
                      onDelete={canDelete(c) ? () => setDeleting(c) : undefined}
                      onSentiment={canWork(c) ? (v) => setSentiment(c.id, v) : undefined}
                    />
                  ))}
                  {items.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-slate-400">Nothing here</p>}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {deleting && (
        <DeleteDialog
          company={deleting}
          isMine={deleting.owner_id === me.id}
          onClose={() => setDeleting(null)}
          onDeleted={(id) => {
            setCompanies((cs) => cs?.filter((x) => x.id !== id) ?? null)
            setDeleting(null)
          }}
        />
      )}
    </div>
  )
}

/** Confirms a delete, spelling out what goes with the company before anything is removed. */
function DeleteDialog({
  company,
  isMine,
  onClose,
  onDeleted,
}: {
  company: Company
  isMine: boolean
  onClose: () => void
  onDeleted: (id: string) => void
}) {
  const [impact, setImpact] = useState<{ contacts: number; emails: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api<{ contacts: Contact[]; activities: Activity[] }>(`/api/companies/${company.id}`).then(
      (d) => setImpact({ contacts: d.contacts.length, emails: d.activities.filter((a) => a.type === 'email_sent').length }),
      (e) => setError(e.message),
    )
  }, [company.id])

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await api(`/api/companies/${company.id}`, { method: 'DELETE' })
      onDeleted(company.id)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const whose = isMine ? 'your' : `${displayName(company.owner)}'s`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" onClick={onClose}>
      <Card className="w-full max-w-md p-6">
        <div onClick={(e) => e.stopPropagation()} className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-bruin-900">Delete {company.name}?</h2>
          {!impact && !error ? (
            <div className="flex justify-center py-4 text-slate-400">
              <Spinner />
            </div>
          ) : impact ? (
            <div className="space-y-2 text-[14px] text-slate-600">
              <p>
                This removes it from the pipeline along with {impact.contacts ? plural(impact.contacts, 'saved contact') : 'its contacts'} and its
                timeline. It can’t be undone.
              </p>
              {impact.emails > 0 && (
                <p className="rounded-md bg-warning-bg px-3 py-2 text-[13px] text-warning-fg">
                  {plural(impact.emails, 'logged email')} on this company will stop counting toward {whose} email totals.
                </p>
              )}
            </div>
          ) : null}
          {error && <p className="text-[13px] text-danger-fg">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} disabled={!impact} onClick={confirm}>
              Delete company
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}

function CompanyCard({
  c,
  draggable,
  onDragStart,
  onDragEnd,
  dragging,
  showOwner,
  onDelete,
  onSentiment,
}: {
  c: Company
  draggable: boolean
  onDragStart: () => void
  onDragEnd: () => void
  dragging: boolean
  showOwner: boolean
  onDelete?: () => void
  onSentiment?: (v: ReplySentiment | null) => void
}) {
  const days = daysSince(c.stage_changed_at)
  const today = new Date().toISOString().slice(0, 10)
  const overdue = c.next_step_at && c.next_step_at <= today
  const stale = c.stage === 'contacted' && days >= 5
  // Positive/negative is offered once a company has replied (and kept on later stages).
  const showSentiment = onSentiment && SENTIMENT_STAGES.includes(c.stage)
  return (
    <div className="group relative">
      <Link
        href={`/companies/${c.id}`}
        draggable={draggable}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          onDragStart()
        }}
        onDragEnd={onDragEnd}
        className={cx(
          'block rounded-md border p-3 shadow-[0_1px_2px_rgba(19,26,33,.05)] transition hover:border-bruin-300',
          c.reply_sentiment === 'positive'
            ? 'border-success/30 bg-success-bg'
            : c.reply_sentiment === 'negative'
              ? 'border-danger/30 bg-danger-bg'
              : 'border-slate-200 bg-white',
          draggable && 'cursor-grab active:cursor-grabbing',
          dragging && 'opacity-40',
        )}
      >
        <div className="flex items-start gap-2.5">
          <CompanyLogo name={c.name} logo={c.logo_url} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium text-slate-800">{c.name}</p>
            <p className="truncate text-[12px] text-slate-500">{c.industry ?? c.domain ?? '—'}</p>
          </div>
          {showOwner && <Avatar member={c.owner} size={22} />}
        </div>
        {(c.next_step || stale) && (
          <p className={cx('mt-2 truncate rounded px-1.5 py-0.5 text-[12px]', overdue ? 'bg-danger-bg text-danger-fg' : stale ? 'bg-warning-bg text-warning-fg' : 'bg-slate-50 text-slate-600')}>
            {c.next_step ? `${c.next_step}${c.next_step_at ? ` · ${c.next_step_at.slice(5)}` : ''}` : 'No reply yet — follow up'}
          </p>
        )}
        <p className="mt-2 text-[12px] text-slate-400 tabular">{days === 0 ? 'Moved today' : `${days}d in stage`}</p>
      </Link>
      {showSentiment && (
        // Outside the link so clicking never opens the company. Clicking the active choice clears it.
        <div className="absolute right-9 bottom-2 flex gap-0.5">
          {(['positive', 'negative'] as const).map((v) => {
            const active = c.reply_sentiment === v
            const label = v === 'positive' ? 'Positive reply' : 'Negative reply'
            return (
              <button
                key={v}
                type="button"
                onClick={() => onSentiment(active ? null : v)}
                title={active ? `Clear “${label.toLowerCase()}”` : `Mark as ${label.toLowerCase()}`}
                aria-label={label}
                aria-pressed={active}
                className={cx(
                  'rounded p-1 transition',
                  active
                    ? v === 'positive'
                      ? 'bg-success text-white'
                      : 'bg-danger text-white'
                    : v === 'positive'
                      ? 'text-slate-400 hover:bg-success-bg hover:text-success-fg'
                      : 'text-slate-400 hover:bg-danger-bg hover:text-danger-fg',
                )}
              >
                <svg viewBox="0 0 24 24" className={cx('size-4', v === 'negative' && 'rotate-180')} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M7 11v9H4v-9h3Zm0 0 4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.3 20H7" />
                </svg>
              </button>
            )
          })}
        </div>
      )}
      {onDelete && (
        // Outside the link so clicking it never opens the company; shown on hover (always on touch screens).
        <button
          type="button"
          onClick={onDelete}
          title={`Delete ${c.name}`}
          aria-label={`Delete ${c.name}`}
          className="absolute right-2 bottom-2 rounded p-1 text-slate-400 transition hover:bg-danger-bg hover:text-danger-fg focus:opacity-100 md:opacity-0 md:group-hover:opacity-100"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
          </svg>
        </button>
      )}
    </div>
  )
}
