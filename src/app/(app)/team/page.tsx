'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import type { Member, Role } from '@/lib/types'
import { useMember } from '@/components/Shell'
import { Avatar, Button, Card, CardHeader, cx, displayName, Input, Label, PageHeader, relTime, Segmented, Spinner } from '@/components/ui'

type Range = 'week' | '30d' | 'all'
interface Usage {
  total: number
  byMember: Record<string, { org_search: number; person_reveal: number; total: number }>
}

export default function TeamPage() {
  const me = useMember()
  const router = useRouter()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [range, setRange] = useState<Range>('week')
  const [error, setError] = useState('')

  useEffect(() => {
    if (me.role !== 'admin') router.replace('/')
  }, [me.role, router])
  useEffect(() => {
    api<{ members: Member[] }>('/api/admin/members').then((r) => setMembers(r.members), (e) => setError(e.message))
  }, [])
  useEffect(() => {
    api<Usage>(`/api/admin/usage?range=${range}`).then(setUsage, () => {})
  }, [range])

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

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Team & credits" sub="Who's on the committee, their weekly goals, and what they're spending on Apollo." />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {error && <p className="rounded-md bg-danger-bg px-4 py-3 text-danger-fg">{error}</p>}
          <Card>
            <CardHeader
              title="Committee"
              sub="Goals and caps save when you click away"
              action={
                <Segmented<Range>
                  value={range}
                  onChange={setRange}
                  options={[
                    { value: 'week', label: 'Credits this week' },
                    { value: '30d', label: '30 days' },
                    { value: 'all', label: 'All time' },
                  ]}
                />
              }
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
                      <th className="px-3 py-2.5 font-semibold">Sourced / wk</th>
                      <th className="px-3 py-2.5 font-semibold">Contacted / wk</th>
                      <th className="px-3 py-2.5 font-semibold">Reveals / day</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Credits</th>
                      <th className="px-3 py-2.5 font-semibold">Last seen</th>
                      <th className="px-5 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {[...active, ...inactive].map((m) => (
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
                        <td className="px-3 py-2.5"><NumberCell key={m.weekly_goal_sourced} value={m.weekly_goal_sourced} onSave={(v) => update(m.id, { weekly_goal_sourced: v })} /></td>
                        <td className="px-3 py-2.5"><NumberCell key={m.weekly_goal_contacted} value={m.weekly_goal_contacted} onSave={(v) => update(m.id, { weekly_goal_contacted: v })} /></td>
                        <td className="px-3 py-2.5"><NumberCell key={m.daily_reveal_cap} value={m.daily_reveal_cap} onSave={(v) => update(m.id, { daily_reveal_cap: v })} /></td>
                        <td className="px-3 py-2.5 text-right text-[13px] tabular">{usage?.byMember[m.id]?.total ?? 0}</td>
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
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <AddMember onAdded={(m) => setMembers((ms) => [...(ms ?? []), m])} />
          <Card className="px-5 py-4">
            <p className="text-[12px] font-semibold tracking-wide text-slate-500 uppercase">Apollo credits used</p>
            <p className="mt-1 font-display text-[32px] leading-none font-semibold text-bruin-900 tabular">{usage?.total ?? '–'}</p>
            <p className="mt-2 text-[13px] text-slate-500">Company searches cost 1 per page; email reveals cost 1 each. Free: people search.</p>
          </Card>
        </div>
      </div>
    </div>
  )
}

function NumberCell({ value, onSave }: { value: number; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(value))
  return (
    <input
      type="number"
      min={0}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = Number(v)
        if (Number.isInteger(n) && n >= 0 && n !== value) onSave(n)
        else setV(String(value))
      }}
      className="h-8 w-16 rounded border border-slate-200 px-2 text-[13px] tabular focus:border-bruin-500 focus:outline-none"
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
