'use client'

import Link from 'next/link'
import { STAGE_LABEL, TOUCH_LABEL, type Activity, type TouchType } from '@/lib/types'
import { Avatar, displayName, relTime } from './ui'

function describe(a: Activity): string {
  switch (a.type) {
    case 'sourced':
      return 'sourced'
    case 'stage_change':
      return `moved to ${a.to_stage ? STAGE_LABEL[a.to_stage] : '—'}`
    case 'email_revealed':
      return 'unlocked a contact at'
    case 'reassigned':
      return `reassigned to ${a.body ?? 'someone'}`
    default:
      return `${TOUCH_LABEL[a.type as TouchType].toLowerCase()} —`
  }
}

export function ActivityItem({ a, showCompany = true }: { a: Activity; showCompany?: boolean }) {
  const showBody = a.body && a.type !== 'reassigned'
  return (
    <li className="flex gap-3 py-2.5">
      <Avatar member={a.actor} size={26} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-snug text-slate-600">
          <span className="font-medium text-slate-800">{displayName(a.actor)}</span> {describe(a)}{' '}
          {showCompany && a.company && (
            <Link href={`/companies/${a.company.id}`} className="font-medium text-bruin-600 hover:underline">
              {a.company.name}
            </Link>
          )}
        </p>
        {showBody && <p className="mt-0.5 line-clamp-2 text-[13px] whitespace-pre-line text-slate-500">{a.body}</p>}
      </div>
      <time className="shrink-0 text-[12px] text-slate-400 tabular" dateTime={a.created_at}>
        {relTime(a.created_at)}
      </time>
    </li>
  )
}
