'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import type { CreditStatus, Member, PortfolioStatus, Role, TeamSettings } from '@/lib/types'
import { useMember } from '@/components/Shell'
import { Avatar, Button, Card, CardHeader, cx, displayName, Input, Label, PageHeader, ProgressBar, relTime, Segmented, Spinner } from '@/components/ui'

interface Usage {
  total: number
  byMember: Record<string, { org_search: number; person_reveal: number; total: number }>
}

export default function TeamPage() {
  const me = useMember()
  const router = useRouter()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (me.role !== 'admin') router.replace('/')
  }, [me.role, router])
  useEffect(() => {
    api<{ members: Member[] }>('/api/admin/members').then((r) => setMembers(r.members), (e) => setError(e.message))
    api<Usage>('/api/admin/usage?range=week').then(setUsage, () => {})
  }, [])

  async function update(id: string, patch: Partial<Member>) {
    setError('')
    try {
      const r = await api<{ member: Member }>(`/api/admin/members/${id}`, { method: 'PATCH', body: patch })
      setMembers((ms) => ms?.map((m) => (m.id === id ? r.member : m)) ?? null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const active = members?.filter((m) => m.is_active) ?? []
  const inactive = members?.filter((m) => !m.is_active) ?? []
  const capTotal = active.reduce((sum, m) => sum + m.weekly_credit_cap, 0)

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Team & credits" sub="Who's on the committee, their weekly goals, and how many Apollo credits each person can spend." />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {error && <p className="rounded-md bg-danger-bg px-4 py-3 text-danger-fg">{error}</p>}
          <Card>
            <CardHeader
              title="Committee"
              sub="Goals and limits save when you click away. Weeks run Monday to Sunday, Pacific time. Emails / day caps sending from Send emails (max 400)."
            />
            {!members ? (
              <div className="flex justify-center py-10 text-slate-400"><Spinner /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-100 text-[12px] tracking-wide text-slate-500 uppercase">
                      <th className="px-5 py-2.5 font-semibold">Member</th>
                      <th className="px-3 py-2.5 font-semibold">Role</th>
                      <th className="px-3 py-2.5 font-semibold">Emails / wk</th>
                      <th className="px-3 py-2.5 font-semibold">Sourced / wk</th>
                      <th className="px-3 py-2.5 font-semibold">Credit cap / wk</th>
                      <th className="px-3 py-2.5 font-semibold" title="Emails per day through Send emails. Max 400 (Gmail allows ~500).">Emails / day</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Used this wk</th>
                      <th className="px-3 py-2.5 font-semibold">Last seen</th>
                      <th className="px-5 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {[...active, ...inactive].map((m) => {
                      const used = usage?.byMember[m.id]?.total ?? 0
                      return (
                        <tr key={m.id} className={cx('border-b border-slate-50 last:border-0', !m.is_active && 'opacity-50')}>
                          <td className="px-5 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <Avatar member={m} size={28} />
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800">{displayName(m)}</p>
                                <p className="text-[12px] text-slate-500">{m.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={m.role}
                              disabled={m.id === me.id}
                              onChange={(e) => update(m.id, { role: e.target.value as Role })}
                              className="h-8 rounded border border-slate-200 bg-white px-1.5 text-[13px]"
                            >
                              <option value="member">Member</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="px-3 py-2.5"><NumberCell key={m.weekly_goal_emails} value={m.weekly_goal_emails} onSave={(v) => update(m.id, { weekly_goal_emails: v })} /></td>
                          <td className="px-3 py-2.5"><NumberCell key={m.weekly_goal_sourced} value={m.weekly_goal_sourced} onSave={(v) => update(m.id, { weekly_goal_sourced: v })} /></td>
                          <td className="px-3 py-2.5"><NumberCell key={m.weekly_credit_cap} value={m.weekly_credit_cap} onSave={(v) => update(m.id, { weekly_credit_cap: v })} /></td>
                          <td className="px-3 py-2.5"><NumberCell key={`e${m.daily_email_limit}`} value={m.daily_email_limit} max={400} onSave={(v) => update(m.id, { daily_email_limit: v })} /></td>
                          <td className={cx('px-3 py-2.5 text-right text-[13px] tabular', used >= m.weekly_credit_cap && m.weekly_credit_cap > 0 && 'font-semibold text-danger-fg')}>
                            {used}
                          </td>
                          <td className="px-3 py-2.5 text-[13px] text-slate-500">
                            {m.user_id ? relTime(m.last_seen_at) : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px]">Invited</span>}
                          </td>
                          <td className="px-5 py-2.5 text-right">
                            {m.id !== me.id && (
                              <button onClick={() => update(m.id, { is_active: !m.is_active })} className="text-[13px] text-slate-500 hover:text-slate-800">
                                {m.is_active ? 'Deactivate' : 'Reactivate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <TeamCredits weeklyCapTotal={capTotal} />
          <PortfolioCard />
          <AddMember onAdded={(m) => setMembers((ms) => [...(ms ?? []), m])} />
        </div>
      </div>
    </div>
  )
}

/** The PDF attached to emails from Send emails. Admins replace it here; no redeploy needed. */
function PortfolioCard() {
  const [status, setStatus] = useState<PortfolioStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const load = useCallback(() => api<PortfolioStatus>('/api/attachments/portfolio').then(setStatus, () => {}), [])
  useEffect(() => {
    load()
  }, [load])

  async function upload(file: File) {
    setMsg(null)
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return setMsg({ ok: false, text: 'That isn’t a PDF.' })
    if (status && file.size > status.max_bytes) {
      return setMsg({ ok: false, text: `That’s ${mb(file.size)}. Gmail can’t send attachments that big; export a version under ${mb(status.max_bytes)}.` })
    }
    setBusy(true)
    try {
      const { upload_url } = await api<{ upload_url: string }>('/api/admin/portfolio', { body: {} })
      // Straight from the browser to storage, so big files don't pass through our server.
      const form = new FormData()
      form.append('cacheControl', '300')
      form.append('', file)
      const res = await fetch(upload_url, {
        method: 'PUT',
        headers: { 'x-upsert': 'true', apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' },
        body: form,
      })
      if (!res.ok) throw new Error(`Upload failed (${res.status}). ${(await res.text().catch(() => '')).slice(0, 120)}`)
      await load()
      setMsg({
        ok: true,
        text:
          status && file.size > status.warn_bytes
            ? `Uploaded. At ${mb(file.size)} it may land in spam for some recipients; under ${mb(status.warn_bytes)} is safer.`
            : 'Uploaded. New emails will attach this version within a few minutes.',
      })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const p = status?.portfolio
  return (
    <Card>
      <CardHeader title="Portfolio attachment" sub="Attached to emails sent from Send emails" />
      <div className="space-y-3 px-5 py-4">
        {!status ? (
          <Spinner />
        ) : p ? (
          <p className="text-[13px] text-slate-700">
            <span className="font-medium">{p.filename}</span> · {mb(p.size)} · updated {relTime(p.updated_at)}{' '}
            <a href="/api/attachments/portfolio?download=1" target="_blank" rel="noreferrer" className="text-bruin-600 hover:underline">
              Preview
            </a>
          </p>
        ) : (
          <p className="text-[13px] text-slate-500">Nothing uploaded yet. Emails go out without an attachment until you add one.</p>
        )}
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button size="sm" loading={busy} onClick={() => fileRef.current?.click()}>
          {p ? 'Replace PDF' : 'Upload PDF'}
        </Button>
        {status && <p className="text-[12px] text-slate-400">Keep it under {mb(status.warn_bytes)} so it doesn’t trip spam filters.</p>}
        {msg && <p className={cx('text-[12px]', msg.ok ? 'text-success-fg' : 'text-danger-fg')}>{msg.text}</p>}
      </div>
    </Card>
  )
}

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Committee-wide spend this billing cycle, plus the limit and cycle day an admin can change. */
function TeamCredits({ weeklyCapTotal }: { weeklyCapTotal: number }) {
  const [status, setStatus] = useState<CreditStatus | null>(null)
  const [settings, setSettings] = useState<TeamSettings | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api<CreditStatus>('/api/credits').then(setStatus, () => {})
    api<{ settings: TeamSettings }>('/api/admin/settings').then((r) => setSettings(r.settings), (e) => setError(e.message))
  }, [])
  useEffect(load, [load])

  async function save(patch: Partial<TeamSettings>) {
    setError('')
    try {
      const r = await api<{ settings: TeamSettings }>('/api/admin/settings', { method: 'PATCH', body: patch })
      setSettings(r.settings)
      api<CreditStatus>('/api/credits').then(setStatus, () => {})
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const team = status?.team
  // Roughly 4.3 weeks per month: if every cap were used in full, would the team limit hold?
  const monthlyIfAllCapsUsed = Math.round(weeklyCapTotal * 4.3)

  return (
    <Card>
      <CardHeader title="Apollo credits" sub={team ? `This cycle: ${shortDate(team.cycle_start)} – ${shortDate(team.resets_at)}` : 'Loading…'} />
      <div className="space-y-4 px-5 py-4">
        <div>
          <p className="flex items-baseline gap-1.5">
            <span className="font-display text-[32px] leading-none font-semibold text-bruin-900 tabular">{team?.used ?? '–'}</span>
            <span className="text-slate-400 tabular">/ {team?.limit ?? '–'} used</span>
          </p>
          <div className="mt-3 h-1.5">{team && <ProgressBar value={team.used} goal={Math.max(1, team.limit)} />}</div>
          <p className="mt-2 text-[12px] text-slate-500">
            Company searches cost 1 per page and email reveals 1 each. People search is free. When the team hits its limit,
            searches and reveals stop for everyone until the cycle resets.
          </p>
        </div>

        {settings && (
          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
            <div>
              <Label>Monthly limit</Label>
              <NumberCell key={`l${settings.monthly_credit_limit}`} value={settings.monthly_credit_limit} onSave={(v) => save({ monthly_credit_limit: v })} wide />
            </div>
            <div>
              <Label hint="1–28">Resets on day</Label>
              <NumberCell key={`d${settings.cycle_start_day}`} value={settings.cycle_start_day} min={1} max={28} onSave={(v) => save({ cycle_start_day: v })} wide />
            </div>
          </div>
        )}
        {settings && monthlyIfAllCapsUsed > settings.monthly_credit_limit && (
          <p className="rounded-md bg-warning-bg px-3 py-2 text-[12px] text-warning-fg">
            Weekly caps add up to about {monthlyIfAllCapsUsed.toLocaleString()} credits a month, more than the monthly limit. That&apos;s fine
            if not everyone uses their full cap, but the team limit may run out before the month does.
          </p>
        )}
        <p className="text-[12px] text-slate-400">
          Match the limit to your Apollo plan (Basic includes about 2,500 a month) and the reset day to the day it renews.
        </p>
        {error && <p className="text-[13px] text-danger-fg">{error}</p>}
      </div>
    </Card>
  )
}

function NumberCell({
  value,
  onSave,
  min = 0,
  max,
  wide,
}: {
  value: number
  onSave: (v: number) => void
  min?: number
  max?: number
  wide?: boolean
}) {
  const [v, setV] = useState(String(value))
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = Number(v)
        if (Number.isInteger(n) && n >= min && (max === undefined || n <= max) && n !== value) onSave(n)
        else setV(String(value))
      }}
      className={cx('h-8 rounded border border-slate-200 px-2 text-[13px] tabular focus:border-bruin-500 focus:outline-none', wide ? 'w-full' : 'w-16')}
    />
  )
}

function AddMember({ onAdded }: { onAdded: (m: Member) => void }) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('member')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  return (
    <Card>
      <CardHeader title="Add a member" sub="They sign in with this Google account" />
      <form
        className="space-y-3 px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setSaving(true)
          setError('')
          try {
            const r = await api<{ member: Member }>('/api/admin/members', { body: { email, name: name || null, role } })
            onAdded(r.member)
            setEmail('')
            setName('')
          } catch (err) {
            setError((err as Error).message === 'already exists' ? 'That email is already on the roster.' : (err as Error).message)
          } finally {
            setSaving(false)
          }
        }}
      >
        <div>
          <Label>Google email</Label>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="joebruin@g.ucla.edu" />
        </div>
        <div>
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional — filled from Google" />
        </div>
        <div className="flex items-center justify-between">
          <Segmented<Role>
            value={role}
            onChange={setRole}
            options={[
              { value: 'member', label: 'Member' },
              { value: 'admin', label: 'Admin' },
            ]}
          />
          <Button type="submit" variant="primary" loading={saving}>Add</Button>
        </div>
        {error && <p className="text-[13px] text-danger-fg">{error}</p>}
      </form>
    </Card>
  )
}
