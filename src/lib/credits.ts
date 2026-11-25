import 'server-only'
import { db } from './supabase/admin'
import { HttpError, must } from './http'
import { billingCycle, endOfWeek, startOfWeek } from './time'
import type { CreditStatus, Member, TeamSettings } from './types'

/**
 * Apollo credit budgeting. The committee shares one paid Apollo seat, so every call that
 * spends credits goes through here: it is refused up front if it would take the caller
 * past their weekly cap (members.weekly_credit_cap) or the committee past its monthly
 * limit (team_settings), and recorded in apollo_usage afterwards.
 *
 * The check and the insert are not one transaction, so two requests racing at the very
 * edge of a cap can overshoot it by a credit or two. That is fine for budgeting.
 */

export async function teamSettings(): Promise<TeamSettings> {
  const row = must(
    await db().from('team_settings').select('monthly_credit_limit, cycle_start_day').eq('id', true).maybeSingle<TeamSettings>(),
  )
  // A missing row means the migration's insert was skipped: fail closed rather than spend freely.
  return row ?? { monthly_credit_limit: 0, cycle_start_day: 1 }
}

async function creditsSince(from: Date, actorId?: string): Promise<number> {
  let q = db().from('apollo_usage').select('credits').gte('created_at', from.toISOString()).limit(100_000)
  if (actorId) q = q.eq('actor_id', actorId)
  const rows = must(await q) as { credits: number }[]
  return rows.reduce((sum, r) => sum + r.credits, 0)
}

export async function creditStatus(member: Member): Promise<CreditStatus> {
  const settings = await teamSettings()
  const cycle = billingCycle(settings.cycle_start_day)
  const [memberUsed, teamUsed] = await Promise.all([creditsSince(startOfWeek(), member.id), creditsSince(cycle.from)])
  const memberLeft = Math.max(0, member.weekly_credit_cap - memberUsed)
  const teamLeft = Math.max(0, settings.monthly_credit_limit - teamUsed)
  return {
    member: { used: memberUsed, cap: member.weekly_credit_cap, left: memberLeft, resets_at: endOfWeek().toISOString() },
    team: {
      used: teamUsed,
      limit: settings.monthly_credit_limit,
      left: teamLeft,
      cycle_start: cycle.from.toISOString(),
      resets_at: cycle.to.toISOString(),
    },
    available: Math.min(memberLeft, teamLeft),
  }
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric' })
}

/** Throw a 429 explaining which cap is hit if the caller can't spend `cost` credits now. */
export async function assertCredits(member: Member, cost: number): Promise<CreditStatus> {
  const status = await creditStatus(member)
  if (status.team.left < cost) {
    throw new HttpError(
      429,
      `The committee has used its ${status.team.limit} Apollo credits for this cycle. They reset ${shortDate(status.team.resets_at)}. Ask an admin if this is urgent.`,
      { credits: status },
    )
  }
  if (status.member.left < cost) {
    throw new HttpError(
      429,
      status.member.cap === 0
        ? 'You don’t have Apollo credits. Ask an admin to set a weekly credit cap for you.'
        : `You’ve used your ${status.member.cap} Apollo credits for this week. They reset ${shortDate(status.member.resets_at)}. Ask an admin to raise your cap if you need more.`,
      { credits: status },
    )
  }
  return status
}

export async function recordUsage(
  member: Member,
  kind: 'org_search' | 'person_reveal',
  credits: number,
  detail: Record<string, unknown>,
) {
  const { error } = await db().from('apollo_usage').insert({ actor_id: member.id, kind, credits, detail })
  // Apollo already charged us; never fail the user's request over bookkeeping, but make it visible.
  if (error) console.error('apollo_usage insert failed', error.message, { member: member.id, kind, credits })
}
