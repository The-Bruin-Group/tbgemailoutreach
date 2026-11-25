'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { STAGES, STAGE_LABEL, type Activity, type MemberStats, type StatsResponse } from '@/lib/types'
import { useMember } from '@/components/Shell'
import { ActivityItem } from '@/components/ActivityItem'
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  cx,
  daysSince,
  displayName,
  EmptyState,
  PageHeader,
  ProgressBar,
  relTime,
  Segmented,
  Spinner,
  STAGE_DOT,
} from '@/components/ui'

type Range = 'week' | 'last_week' | '30d'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function DashboardPage() {
  const me = useMember()
  const [range, setRange] = useState<Range>('week')
  const [followScope, setFollowScope] = useState<'me' | 'all'>(me.role === 'admin' ? 'all' : 'me')
  const [stats, setStats] = useState<StatsResponse | null>(null)
  const [feed, setFeed] = useState<Activity[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<StatsResponse>(`/api/stats?range=${range}&followups=${followScope}`).then(setStats, (e) => setError(e.message))
  }, [range, followScope])
  useEffect(() => {
    api<{ activities: Activity[] }>('/api/activity?limit=25').then((r) => setFeed(r.activities), () => setFeed([]))
  }, [])

  const mine = stats?.members.find((m) => m.member.id === me.id)
  const weekly = range === 'week' || range === 'last_week'

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={`${greeting()}, ${displayName(me).split(' ')[0]}`}
        sub={stats ? `${stats.range.label} · committee output and what needs you next` : 'Loading…'}
        action={
          <div className="flex gap-2">
            <Segmented<Range>
              value={range}
              onChange={setRange}
              options={[
                { value: 'week', label: 'This week' },
                { value: 'last_week', label: 'Last week' },
                { value: '30d', label: '30 days' },
              ]}
            />
            <Link href="/log">
              <Button>Log an email</Button>
            </Link>
            <Link href="/source">
              <Button variant="primary">Find companies</Button>
            </Link>
          </div>
        }
      />

      {error && <p className="mb-4 rounded-md bg-danger-bg px-4 py-3 text-danger-fg">{error}</p>}

      {/* Your numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Emails sent" value={mine?.emails} goal={weekly ? me.weekly_goal_emails : undefined} />
        <Kpi label="Companies sourced" value={mine?.sourced} goal={weekly ? me.weekly_goal_sourced : undefined} />
        <Kpi label="Replies" value={mine?.replied} />
        <Kpi label="Meetings booked" value={mine?.meetings} sub={mine?.won ? `${mine.won} signed` : undefined} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        {/* Scoreboard */}
        <Card className="xl:col-span-2">
          <CardHeader title="Committee scoreboard" sub="Credited to whoever logged it. Goals are weekly; every logged email counts, follow-ups included." />
          {!stats ? (
            <div className="flex justify-center py-12 text-slate-400"><Spinner /></div>
          ) : stats.members.length === 0 ? (
            <EmptyState title="No members yet" body="Add the committee on the Team page." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-[12px] tracking-wide text-slate-500 uppercase">
                    <th className="px-5 py-2.5 font-semibold">Member</th>
                    <th className="w-36 px-3 py-2.5 font-semibold">Emails sent</th>
                    <th className="w-36 px-3 py-2.5 font-semibold">Sourced</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Replies</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Meetings</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Signed</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.members.map((s) => (
                    <ScoreRow key={s.member.id} s={s} weekly={weekly} isMe={s.member.id === me.id} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          {/* Follow-ups */}
          <Card>
            <CardHeader
              title="Needs follow-up"
              sub={`Due next steps, or contacted ${5}+ days with no reply`}
              action={
                <Segmented<'me' | 'all'>
                  value={followScope}
                  onChange={setFollowScope}
                  options={[
                    { value: 'me', label: 'Mine' },
                    { value: 'all', label: 'All' },
                  ]}
                />
              }
            />
            {!stats ? (
              <div className="flex justify-center py-8 text-slate-400"><Spinner /></div>
            ) : stats.followups.length === 0 ? (
              <p className="px-5 py-6 text-center text-slate-500">Nothing overdue. Nice.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {stats.followups.slice(0, 8).map((f) => (
                  <li key={f.id}>
                    <Link href={`/companies/${f.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-800">{f.name}</p>
                        <p className="truncate text-[12px] text-slate-500">
                          {f.reason === 'due'
                            ? `${f.next_step ?? 'Next step'} · due ${f.next_step_at}`
                            : `No reply for ${daysSince(f.stage_changed_at)} days`}
                        </p>
                      </div>
                      {followScope === 'all' && <Avatar member={f.owner} size={22} />}
                      <span className={cx('size-2 rounded-full', f.reason === 'due' ? 'bg-danger' : 'bg-warning')} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Funnel */}
          <Card>
            <CardHeader title="Pipeline" sub="Every company, by current stage" action={<Link href="/pipeline" className="text-[13px] font-medium text-bruin-600 hover:underline">Open board</Link>} />
            <div className="space-y-2 px-5 py-4">
              {STAGES.map((s) => {
                const n = stats?.funnel[s] ?? 0
                const max = Math.max(1, ...Object.values(stats?.funnel ?? { x: 1 }))
                return (
                  <div key={s} className="flex items-center gap-3">
                    <span className="w-20 shrink-0 text-[13px] text-slate-600">{STAGE_LABEL[s]}</span>
                    <div className="h-5 flex-1 overflow-hidden rounded bg-slate-50">
                      <div className={cx('h-full rounded', STAGE_DOT[s])} style={{ width: `${(n / max) * 100}%`, minWidth: n ? 4 : 0 }} />
                    </div>
                    <span className="w-8 text-right text-[13px] font-medium text-slate-700 tabular">{n}</span>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      </div>

      {/* Activity feed */}
      <Card className="mt-6">
        <CardHeader title="Recent activity" />
        {!feed ? (
          <div className="flex justify-center py-8 text-slate-400"><Spinner /></div>
        ) : feed.length === 0 ? (
          <EmptyState title="Quiet so far" body="Activity shows up here as the committee sources and reaches out." />
        ) : (
          <ul className="divide-y divide-slate-100 px-5">
            {feed.map((a) => (
              <ActivityItem key={a.id} a={a} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Kpi({ label, value, goal, sub }: { label: string; value?: number; goal?: number; sub?: string }) {
  const v = value ?? 0
  const hit = goal !== undefined && goal > 0 && v >= goal
  return (
    <Card className="px-5 py-4">
      <p className="text-[12px] font-semibold tracking-wide text-slate-500 uppercase">{label}</p>
      <p className="mt-1 flex items-baseline gap-1.5">
        <span className="font-display text-[32px] leading-none font-semibold text-bruin-900 tabular">{value ?? '–'}</span>
        {goal !== undefined && <span className="text-slate-400 tabular">/ {goal}</span>}
        {hit && <span className="ml-auto rounded-full bg-gold-100 px-2 py-0.5 text-[12px] font-medium text-gold-700">Goal hit</span>}
      </p>
      <div className="mt-3 h-1.5">{goal !== undefined ? <ProgressBar value={v} goal={goal} /> : sub && <p className="-mt-1 text-[12px] text-slate-500">{sub}</p>}</div>
    </Card>
  )
}

function ScoreRow({ s, weekly, isMe }: { s: MemberStats; weekly: boolean; isMe: boolean }) {
  const idle = s.emails + s.sourced + s.contacted + s.replied + s.meetings === 0
  return (
    <tr className={cx('border-b border-slate-50 last:border-0', isMe && 'bg-bruin-50/50')}>
      <td className="px-5 py-2.5">
        <div className="flex items-center gap-2.5">
          <Avatar member={s.member} size={28} />
          <span className="font-medium text-slate-800">{displayName(s.member)}</span>
          {isMe && <span className="text-[12px] text-slate-400">you</span>}
        </div>
      </td>
      <td className="px-3 py-2.5">
        <GoalCell value={s.emails} goal={weekly ? s.member.weekly_goal_emails : undefined} />
      </td>
      <td className="px-3 py-2.5">
        <GoalCell value={s.sourced} goal={weekly ? s.member.weekly_goal_sourced : undefined} />
      </td>
      <td className="px-3 py-2.5 text-right tabular">{s.replied}</td>
      <td className="px-3 py-2.5 text-right tabular">{s.meetings}</td>
      <td className={cx('px-3 py-2.5 text-right tabular', s.won > 0 && 'font-semibold text-gold-700')}>{s.won}</td>
      <td className="px-5 py-2.5 text-right text-[13px]">
        {idle ? (
          <span className="rounded-full bg-warning-bg px-2 py-0.5 text-[12px] font-medium text-warning-fg">No activity</span>
        ) : (
          <span className="text-slate-500 tabular">{relTime(s.last_active_at)}</span>
        )}
      </td>
    </tr>
  )
}

function GoalCell({ value, goal }: { value: number; goal?: number }) {
  return (
    <div>
      <span className="text-[13px] font-medium text-slate-800 tabular">
        {value}
        {goal !== undefined && <span className="font-normal text-slate-400"> / {goal}</span>}
      </span>
      {goal !== undefined && (
        <div className="mt-1">
          <ProgressBar value={value} goal={goal} />
        </div>
      )}
    </div>
  )
}
