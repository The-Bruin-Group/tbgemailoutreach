'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import type { Company, Contact, MemberSummary, StatsResponse } from '@/lib/types'
import { useMember } from '@/components/Shell'
import { Button, Card, CardHeader, cx, displayName, Input, Label, PageHeader, ProgressBar } from '@/components/ui'

const APOLLO_URL = 'https://www.apollo.io/'

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: 'Find companies',
    body: (
      <>
        Search on{' '}
        <Link href="/source" className="font-medium text-bruin-600 hover:underline">
          Find companies
        </Link>{' '}
        and add good fits to your pipeline. Each page of results uses 1 of your weekly Apollo credits. Anything someone else already has is
        marked, so nobody doubles up.
      </>
    ),
  },
  {
    title: 'Find a decision-maker',
    body: 'On the company page, search people by title. Founders, CEOs, COOs and Heads of Operations work best. Searching people is free.',
  },
  {
    title: 'Get their email',
    body: 'Click “Get email” to reveal it. That uses 1 credit, so only reveal people you’ll actually email.',
  },
  {
    title: 'Send it',
    body: (
      <>
        Use{' '}
        <Link href="/send" className="font-medium text-bruin-600 hover:underline">
          Send emails
        </Link>{' '}
        to mail-merge a template to several contacts at once from your own Gmail. Those are logged for you automatically.
      </>
    ),
  },
  {
    title: 'Log anything you sent elsewhere',
    body: 'If you emailed someone straight from your inbox, log it here or on the company page right away. Follow-ups count too. Logging an email moves the company to Contacted.',
  },
]

export default function LogPage() {
  const me = useMember()
  const [sentThisWeek, setSentThisWeek] = useState<number | null>(null)

  const refresh = useCallback(() => {
    api<StatsResponse>('/api/stats?range=week&followups=me').then(
      (s) => setSentThisWeek(s.members.find((m) => m.member.id === me.id)?.emails ?? 0),
      () => {},
    )
  }, [me.id])
  useEffect(refresh, [refresh])

  const goal = me.weekly_goal_emails

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Log an email"
        sub={`Every email counts toward your goal of ${goal} a week. Emails sent from Send emails are logged for you; log anything you sent elsewhere here.`}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <WeeklyGoal sent={sentThisWeek} goal={goal} />
          <Card>
            <CardHeader title="How sourcing works" sub="Everyone on the committee follows the same steps." />
            <ol className="space-y-4 px-5 py-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-bruin-800 text-[13px] font-semibold text-white tabular">
                    {i + 1}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="font-semibold text-slate-800">{s.title}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-slate-600">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="px-5 py-4">
            <p className="font-semibold text-slate-800">Out of Apollo credits for the week?</p>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
              Keep going with your own free account at{' '}
              <a href={APOLLO_URL} target="_blank" rel="noreferrer" className="font-medium text-bruin-600 hover:underline">
                apollo.io
              </a>
              , then log those emails here with the form. They count toward your goal the same way.
            </p>
          </Card>
        </div>

        <div className="lg:sticky lg:top-8 lg:h-fit">
          <LogEmailForm onLogged={refresh} />
        </div>
      </div>
    </div>
  )
}

function WeeklyGoal({ sent, goal }: { sent: number | null; goal: number }) {
  const v = sent ?? 0
  const left = Math.max(0, goal - v)
  return (
    <Card className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[12px] font-semibold tracking-wide text-slate-500 uppercase">Emails sent this week</p>
        <p className="text-[12px] text-slate-400">Weeks run Monday to Sunday, Pacific time</p>
      </div>
      <p className="mt-1 flex items-baseline gap-1.5">
        <span className="font-display text-[32px] leading-none font-semibold text-bruin-900 tabular">{sent ?? '–'}</span>
        <span className="text-slate-400 tabular">/ {goal}</span>
        {sent !== null && (
          <span
            className={cx(
              'ml-auto rounded-full px-2 py-0.5 text-[12px] font-medium',
              left === 0 ? 'bg-gold-100 text-gold-700' : 'bg-slate-100 text-slate-600',
            )}
          >
            {left === 0 ? 'Goal hit' : `${left} to go`}
          </span>
        )}
      </p>
      <div className="mt-3 h-1.5">
        <ProgressBar value={v} goal={goal} />
      </div>
    </Card>
  )
}

const EMPTY_FORM = { name: '', domain: '', first_name: '', last_name: '', title: '', email: '', note: '' }

function LogEmailForm({ onLogged }: { onLogged: () => void }) {
  const me = useMember()
  const [f, setF] = useState(EMPTY_FORM)
  const [sent, setSent] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<React.ReactNode>('')
  const [done, setDone] = useState<{ id: string; name: string; logged: boolean } | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const trimmed = (v: string) => v.trim() || null

  /** The company to log against: newly added, or the existing one if it's ours or unclaimed. */
  async function resolveCompany(): Promise<{ id: string; name: string; isNew: boolean } | null> {
    try {
      const { company } = await api<{ company: Company }>('/api/companies', { body: { name: f.name.trim(), domain: f.domain.trim() } })
      return { id: company.id, name: company.name, isNew: true }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e
      const existing = e.data.existing as { id: string; name: string; owner: MemberSummary | null }
      if (existing.owner && existing.owner.id !== me.id && me.role !== 'admin') {
        setError(
          <>
            <Link href={`/companies/${existing.id}`} className="font-medium underline">
              {existing.name}
            </Link>{' '}
            is already in {displayName(existing.owner)}&apos;s pipeline. Pick another company, or ask them or an admin to hand it over.
          </>,
        )
        return null
      }
      if (!existing.owner) await api(`/api/companies/${existing.id}`, { method: 'PATCH', body: { owner_id: me.id } })
      return { id: existing.id, name: existing.name, isNew: false }
    }
  }

  async function resolveContact(companyId: string, isNew: boolean): Promise<string | null> {
    const email = f.email.trim().toLowerCase()
    if (!email && !f.first_name.trim() && !f.last_name.trim()) return null
    if (!isNew && email) {
      const { contacts } = await api<{ contacts: Contact[] }>(`/api/companies/${companyId}`)
      const match = contacts.find((c) => c.email === email)
      if (match) return match.id
    }
    const { contact } = await api<{ contact: Contact }>(`/api/companies/${companyId}/contacts`, {
      body: { first_name: trimmed(f.first_name), last_name: trimmed(f.last_name), title: trimmed(f.title), email: email || null },
    })
    return contact.id
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setDone(null)
    let company: Awaited<ReturnType<typeof resolveCompany>> = null
    try {
      company = await resolveCompany()
      if (!company) return
      const contactId = await resolveContact(company.id, company.isNew)
      if (sent) {
        await api(`/api/companies/${company.id}/activities`, {
          body: { type: 'email_sent', contact_id: contactId, body: trimmed(f.note) },
        })
      }
      setDone({ id: company.id, name: company.name, logged: sent })
      setF(EMPTY_FORM)
      onLogged()
    } catch (err) {
      const msg = (err as Error).message
      setError(company ? `${company.name} is in your pipeline, but the rest didn't save: ${msg}. Finish it from the company page.` : msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Log an email" sub="Adds the company and contact to your pipeline if they're new" />
      <form onSubmit={submit} className="space-y-4 px-5 py-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2 sm:col-span-1">
            <Label>Company</Label>
            <Input required value={f.name} onChange={set('name')} placeholder="Acme Inc." />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <Label hint="catches duplicates">Website</Label>
            <Input required value={f.domain} onChange={set('domain')} placeholder="acme.com" />
          </div>
        </div>

        <div>
          <Label hint="who you emailed">Contact</Label>
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="First name" value={f.first_name} onChange={set('first_name')} />
            <Input placeholder="Last name" value={f.last_name} onChange={set('last_name')} />
            <Input placeholder="Title" value={f.title} onChange={set('title')} />
            <Input placeholder="Email" type="email" value={f.email} onChange={set('email')} />
          </div>
        </div>

        <div>
          <Label hint="optional">Subject or note</Label>
          <textarea
            value={f.note}
            onChange={set('note')}
            rows={2}
            placeholder="e.g. Intro email: free strategy project"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-bruin-500 focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2 text-[13px] text-slate-700">
          <input type="checkbox" checked={sent} onChange={(e) => setSent(e.target.checked)} className="size-4 accent-bruin-700" />
          I&apos;ve sent this email (counts toward your weekly goal)
        </label>

        {error && <p className="rounded-md bg-danger-bg px-3 py-2 text-[13px] text-danger-fg">{error}</p>}
        {done && (
          <p className="rounded-md bg-success-bg px-3 py-2 text-[13px] text-success-fg">
            {done.logged ? 'Email logged for ' : 'Added '}
            <Link href={`/companies/${done.id}`} className="font-medium underline">
              {done.name}
            </Link>
            .
          </p>
        )}

        <Button type="submit" variant="primary" className="w-full" loading={saving}>
          {sent ? 'Log email' : 'Add to my pipeline'}
        </Button>
      </form>
    </Card>
  )
}
