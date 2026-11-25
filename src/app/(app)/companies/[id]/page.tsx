'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import {
  STAGES,
  STAGE_LABEL,
  TOUCH_LABEL,
  TOUCH_TYPES,
  type Activity,
  type ApolloPersonResult,
  type Company,
  type Contact,
  type MemberSummary,
  type TouchType,
} from '@/lib/types'
import { useMember } from '@/components/Shell'
import { ActivityItem } from '@/components/ActivityItem'
import { CreditsLine, useCredits } from '@/components/Credits'
import { Avatar, Button, Card, CardHeader, Chip, CompanyLogo, cx, displayName, EmptyState, Input, Label, Spinner, StageBadge } from '@/components/ui'

interface Detail {
  company: Company
  contacts: Contact[]
  activities: Activity[]
}

function daysFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

const TITLE_PRESETS = ['Founder', 'CEO', 'COO', 'Chief of Staff', 'Head of Operations', 'VP Strategy', 'Head of Growth', 'Marketing Director']

export default function CompanyPage() {
  const { id } = useParams<{ id: string }>()
  const me = useMember()
  const [data, setData] = useState<Detail | null>(null)
  const [members, setMembers] = useState<MemberSummary[]>([])
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api<Detail>(`/api/companies/${id}`).then(setData, (e) => setError(e.message))
  }, [id])
  useEffect(load, [load])
  useEffect(() => {
    if (me.role === 'admin') api<{ members: MemberSummary[] }>('/api/members').then((r) => setMembers(r.members), () => {})
  }, [me.role])

  if (error && !data) return <p className="rounded-md bg-danger-bg px-4 py-3 text-danger-fg">{error}</p>
  if (!data) return <div className="flex justify-center py-20 text-slate-400"><Spinner /></div>

  const { company: c, contacts, activities } = data
  const canWork = me.role === 'admin' || !c.owner_id || c.owner_id === me.id
  const isMine = c.owner_id === me.id

  async function patch(body: Record<string, unknown>) {
    setError('')
    try {
      const r = await api<{ company: Company }>(`/api/companies/${id}`, { method: 'PATCH', body })
      setData((d) => (d ? { ...d, company: r.company } : d))
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="mx-auto max-w-7xl">
      <Link href="/pipeline" className="text-[13px] text-slate-500 hover:text-slate-700">← Pipeline</Link>

      {/* Header */}
      <div className="mt-3 flex flex-wrap items-start gap-4">
        <CompanyLogo name={c.name} logo={c.logo_url} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[28px] leading-tight font-semibold text-bruin-900">{c.name}</h1>
            <StageBadge stage={c.stage} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 text-[13px] text-slate-500">
            {c.domain && (
              <a href={c.website_url ?? `https://${c.domain}`} target="_blank" rel="noreferrer" className="text-bruin-600 hover:underline">
                {c.domain}
              </a>
            )}
            {c.linkedin_url && (
              <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="text-bruin-600 hover:underline">LinkedIn</a>
            )}
            {[c.industry, c.employee_count ? `${c.employee_count.toLocaleString()} employees` : null, c.location].filter(Boolean).map((t) => (
              <span key={t}>{t}</span>
            ))}
          </p>
          {c.short_description && <p className="mt-2 max-w-3xl text-[13px] text-slate-600">{c.short_description}</p>}
        </div>
        <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <Avatar member={c.owner} size={28} />
          <div className="text-[13px]">
            <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">Owner</p>
            {me.role === 'admin' ? (
              <select value={c.owner_id ?? ''} onChange={(e) => patch({ owner_id: e.target.value || null })} className="-ml-1 bg-transparent font-medium text-slate-800">
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{displayName(m)}</option>
                ))}
              </select>
            ) : (
              <p className="font-medium text-slate-800">{isMine ? 'You' : displayName(c.owner)}</p>
            )}
          </div>
          {!c.owner_id && me.role !== 'admin' && (
            <Button size="sm" variant="primary" onClick={() => patch({ owner_id: me.id })}>Claim</Button>
          )}
        </div>
      </div>

      {/* Stage stepper */}
      <div className="mt-6 flex overflow-x-auto rounded-lg border border-slate-200 bg-white">
        {STAGES.map((s, i) => {
          const current = s === c.stage
          const passed = STAGES.indexOf(c.stage) > i && c.stage !== 'lost'
          return (
            <button
              key={s}
              disabled={!canWork || current}
              onClick={() => patch({ stage: s })}
              className={cx(
                'flex min-w-28 flex-1 items-center justify-center gap-2 border-r border-slate-100 px-3 py-2.5 text-[13px] font-medium transition-colors last:border-0',
                current
                  ? s === 'won'
                    ? 'bg-gold-100 text-gold-700'
                    : s === 'lost'
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-bruin-800 text-white'
                  : passed
                    ? 'text-bruin-700 hover:bg-bruin-50'
                    : 'text-slate-500 hover:bg-slate-50',
                !canWork && 'cursor-default',
              )}
            >
              {passed && <span aria-hidden>✓</span>}
              {STAGE_LABEL[s]}
            </button>
          )
        })}
      </div>

      {!canWork && (
        <p className="mt-3 rounded-md bg-info-bg px-4 py-2.5 text-[13px] text-info-fg">
          This is {displayName(c.owner)}&apos;s company. You can view it, but only they or an admin can work it.
        </p>
      )}
      {error && <p className="mt-3 rounded-md bg-danger-bg px-4 py-2.5 text-[13px] text-danger-fg">{error}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <ContactsCard company={c} contacts={contacts} canWork={canWork} onChange={load} onError={setError} />
          <Card>
            <CardHeader title="Timeline" />
            {activities.length === 0 ? (
              <EmptyState title="No activity yet" />
            ) : (
              <ul className="divide-y divide-slate-100 px-5">
                {activities.map((a) => (
                  <ActivityItem key={a.id} a={a} showCompany={false} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {canWork && <LogTouch companyId={c.id} contacts={contacts} onLogged={(d) => setData((x) => (x ? { ...x, ...d } : x))} onError={setError} />}
          <NextStep key={`${c.next_step}|${c.next_step_at}`} company={c} canWork={canWork} onSave={patch} />
          <Notes company={c} canWork={canWork} onSave={patch} />
        </div>
      </div>
    </div>
  )
}

/* ---------------- Contacts + Apollo people search ---------------- */

function ContactsCard({
  company,
  contacts,
  canWork,
  onChange,
  onError,
}: {
  company: Company
  contacts: Contact[]
  canWork: boolean
  onChange: () => void
  onError: (m: string) => void
}) {
  const [titles, setTitles] = useState<string[]>(['Founder', 'CEO', 'COO'])
  const [people, setPeople] = useState<ApolloPersonResult[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [revealing, setRevealing] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const { credits, refresh: refreshCredits } = useCredits()

  async function findPeople() {
    setSearching(true)
    try {
      const r = await api<{ results: ApolloPersonResult[] }>('/api/apollo/people/search', { body: { company_id: company.id, titles } })
      setPeople(r.results)
    } catch (e) {
      onError((e as Error).message)
    } finally {
      setSearching(false)
    }
  }

  async function reveal(p: ApolloPersonResult) {
    setRevealing(p.apollo_person_id)
    try {
      const r = await api<{ contact: Contact }>('/api/apollo/people/reveal', { body: { company_id: company.id, apollo_person_id: p.apollo_person_id } })
      setPeople((ps) => ps?.map((x) => (x.apollo_person_id === p.apollo_person_id ? { ...x, saved_contact_id: r.contact.id } : x)) ?? null)
      if (!r.contact.email) onError(`Apollo had no email for ${p.first_name ?? 'this person'} — saved them anyway.`)
      onChange()
    } catch (e) {
      onError((e as Error).message)
    } finally {
      setRevealing(null)
      refreshCredits()
    }
  }

  return (
    <Card>
      <CardHeader
        title="Contacts"
        sub={contacts.length ? `${contacts.length} saved` : 'Find a decision-maker to reach out to'}
        action={canWork && <Button size="sm" variant="ghost" onClick={() => setManual((m) => !m)}>{manual ? 'Cancel' : '+ Add manually'}</Button>}
      />

      {manual && <ManualContact companyId={company.id} onSaved={() => { setManual(false); onChange() }} onError={onError} />}

      {contacts.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {contacts.map((ct) => (
            <li key={ct.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-800">
                  {[ct.first_name, ct.last_name].filter(Boolean).join(' ') || 'Unnamed'}
                  {ct.linkedin_url && (
                    <a href={ct.linkedin_url} target="_blank" rel="noreferrer" className="ml-2 text-[12px] font-normal text-bruin-600 hover:underline">LinkedIn</a>
                  )}
                </p>
                <p className="truncate text-[13px] text-slate-500">{ct.title ?? '—'}</p>
              </div>
              {ct.email ? (
                <div className="flex items-center gap-1.5">
                  <a href={`mailto:${ct.email}`} className="font-mono text-[12px] text-slate-700 hover:text-bruin-700">{ct.email}</a>
                  {ct.email_status === 'verified' && <span className="rounded bg-success-bg px-1.5 text-[11px] text-success-fg">verified</span>}
                  {canWork && (
                    <Link href={`/send?contact=${ct.id}`} className="rounded px-1.5 py-0.5 text-[12px] font-medium text-bruin-600 hover:bg-bruin-50">
                      Email
                    </Link>
                  )}
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(ct.email!)
                      setCopied(ct.id)
                      setTimeout(() => setCopied(null), 1500)
                    }}
                    className="rounded px-1.5 py-0.5 text-[12px] text-slate-500 hover:bg-slate-100"
                  >
                    {copied === ct.id ? 'Copied' : 'Copy'}
                  </button>
                </div>
              ) : (
                <span className="text-[12px] text-slate-400">No email</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {canWork && (company.domain || company.apollo_org_id) && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Label hint="Free — names and titles only">Find people on Apollo</Label>
          <div className="flex flex-wrap gap-1.5">
            {TITLE_PRESETS.map((t) => (
              <Chip key={t} active={titles.includes(t)} onClick={() => setTitles((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]))}>
                {t}
              </Chip>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={findPeople} loading={searching}>Search people</Button>
            <CreditsLine credits={credits} />
          </div>

          {people && (
            <ul className="mt-3 divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
              {people.length === 0 && <li className="px-4 py-4 text-center text-[13px] text-slate-500">No one with those titles. Try fewer filters.</li>}
              {people.map((p) => (
                <li key={p.apollo_person_id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-slate-800">{[p.first_name, p.last_name].filter(Boolean).join(' ')}</p>
                    <p className="truncate text-[12px] text-slate-500">{p.title ?? '—'}</p>
                  </div>
                  {p.saved_contact_id ? (
                    <span className="text-[12px] font-medium text-success-fg">Saved</span>
                  ) : (
                    <Button size="sm" variant="primary" disabled={!p.has_email || credits?.available === 0} loading={revealing === p.apollo_person_id} onClick={() => reveal(p)} title="Uses 1 Apollo credit">
                      {p.has_email ? 'Get email · 1 credit' : 'No email on file'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
}

function ManualContact({ companyId, onSaved, onError }: { companyId: string; onSaved: () => void; onError: (m: string) => void }) {
  const [f, setF] = useState({ first_name: '', last_name: '', title: '', email: '', linkedin_url: '' })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  return (
    <form
      className="grid grid-cols-2 gap-2 border-b border-slate-100 px-5 py-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setSaving(true)
        try {
          await api(`/api/companies/${companyId}/contacts`, {
            body: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null])),
          })
          onSaved()
        } catch (err) {
          onError((err as Error).message)
        } finally {
          setSaving(false)
        }
      }}
    >
      <Input placeholder="First name" value={f.first_name} onChange={set('first_name')} />
      <Input placeholder="Last name" value={f.last_name} onChange={set('last_name')} />
      <Input placeholder="Title" value={f.title} onChange={set('title')} />
      <Input placeholder="Email" type="email" value={f.email} onChange={set('email')} />
      <Input placeholder="LinkedIn URL" type="url" value={f.linkedin_url} onChange={set('linkedin_url')} className="col-span-2" />
      <div className="col-span-2 flex justify-end">
        <Button size="sm" variant="primary" type="submit" loading={saving}>Save contact</Button>
      </div>
    </form>
  )
}

/* ---------------- Right rail ---------------- */

function LogTouch({
  companyId,
  contacts,
  onLogged,
  onError,
}: {
  companyId: string
  contacts: Contact[]
  onLogged: (d: { company: Company; activities: Activity[] }) => void
  onError: (m: string) => void
}) {
  const [type, setType] = useState<TouchType>('email_sent')
  const [contactId, setContactId] = useState('')
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const r = await api<{ company: Company; activities: Activity[] }>(`/api/companies/${companyId}/activities`, {
        body: { type, contact_id: contactId || null, body: text.trim() || null },
      })
      onLogged(r)
      setText('')
    } catch (err) {
      onError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Log outreach" sub="Counts toward your weekly numbers" />
      <form onSubmit={submit} className="space-y-3 px-5 py-4">
        <div className="flex flex-wrap gap-1.5">
          {TOUCH_TYPES.map((t) => (
            <Chip key={t} active={type === t} onClick={() => setType(t)}>{TOUCH_LABEL[t]}</Chip>
          ))}
        </div>
        {contacts.length > 0 && (
          <select value={contactId} onChange={(e) => setContactId(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm">
            <option value="">No specific contact</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>{[c.first_name, c.last_name].filter(Boolean).join(' ')}{c.title ? ` — ${c.title}` : ''}</option>
            ))}
          </select>
        )}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder={type === 'note' ? 'What happened?' : 'Optional details'}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-bruin-500 focus:outline-none"
        />
        <Button type="submit" variant="primary" className="w-full" loading={saving} disabled={type === 'note' && !text.trim()}>
          Log {TOUCH_LABEL[type].toLowerCase()}
        </Button>
      </form>
    </Card>
  )
}

function NextStep({ company, canWork, onSave }: { company: Company; canWork: boolean; onSave: (b: Record<string, unknown>) => Promise<void> }) {
  const [step, setStep] = useState(company.next_step ?? '')
  const [date, setDate] = useState(company.next_step_at ?? '')
  const [saving, setSaving] = useState(false)
  const dirty = step !== (company.next_step ?? '') || date !== (company.next_step_at ?? '')

  return (
    <Card>
      <CardHeader title="Next step" />
      <div className="space-y-2.5 px-5 py-4">
        <Input disabled={!canWork} value={step} onChange={(e) => setStep(e.target.value)} placeholder="e.g. Follow up if no reply" />
        <div className="flex items-center gap-2">
          <Input disabled={!canWork} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          {canWork && [3, 7].map((d) => (
            <button key={d} onClick={() => setDate(daysFromNow(d))} className="rounded px-2 py-1 text-[12px] text-slate-500 hover:bg-slate-100">+{d}d</button>
          ))}
        </div>
        {canWork && (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty}
              loading={saving}
              onClick={async () => {
                setSaving(true)
                await onSave({ next_step: step.trim() || null, next_step_at: date || null })
                setSaving(false)
              }}
            >
              Save
            </Button>
            {(company.next_step || company.next_step_at) && (
              <Button size="sm" variant="ghost" onClick={() => onSave({ next_step: null, next_step_at: null })}>Mark done</Button>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

function Notes({ company, canWork, onSave }: { company: Company; canWork: boolean; onSave: (b: Record<string, unknown>) => Promise<void> }) {
  const [notes, setNotes] = useState(company.notes ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  return (
    <Card>
      <CardHeader title="Notes" sub={state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Saves when you click away'} />
      <div className="px-5 py-4">
        <textarea
          disabled={!canWork}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={async () => {
            if (notes === (company.notes ?? '')) return
            setState('saving')
            await onSave({ notes: notes || null })
            setState('saved')
          }}
          rows={6}
          placeholder="Context, angle for the pitch, who referred them…"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-bruin-500 focus:outline-none disabled:bg-slate-50"
        />
      </div>
    </Card>
  )
}

