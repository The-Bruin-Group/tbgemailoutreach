'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { CreditStatus } from '@/lib/types'
import { cx } from './ui'

/** The caller's Apollo credit budget. Call `refresh` after anything that spends credits. */
export function useCredits() {
  const [credits, setCredits] = useState<CreditStatus | null>(null)
  const refresh = useCallback(() => {
    api<CreditStatus>('/api/credits').then(setCredits, () => {})
  }, [])
  useEffect(refresh, [refresh])
  return { credits, refresh }
}

function day(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

/** One line: how many credits the caller can spend now, and which cap is the binding one. */
export function CreditsLine({ credits, className }: { credits: CreditStatus | null; className?: string }) {
  if (!credits) return null
  const { member, team, available } = credits
  const teamBinding = team.left < member.left
  const text =
    available === 0
      ? teamBinding
        ? `Committee is out of Apollo credits until ${day(team.resets_at)}`
        : member.cap === 0
          ? 'No Apollo credits. Ask an admin to set your weekly cap'
          : `You're out of credits until ${day(member.resets_at)}`
      : teamBinding
        ? `${available} credits left for the whole committee until ${day(team.resets_at)}`
        : `${member.left} of ${member.cap} credits left this week`
  return (
    <p className={cx('text-[12px] tabular', available === 0 ? 'font-medium text-danger-fg' : available <= 5 ? 'text-warning-fg' : 'text-slate-500', className)}>
      {text}
    </p>
  )
}
