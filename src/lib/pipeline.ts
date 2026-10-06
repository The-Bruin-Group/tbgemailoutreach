import 'server-only'
import { db } from './supabase/admin'
import { forbidden, MEMBER_SUMMARY, must, notFound } from './http'
import { startOfDay } from './time'
import type { ActivityType, Company, Member, Stage } from './types'

export const COMPANY_SELECT = `*, owner:members!companies_owner_id_fkey(${MEMBER_SUMMARY})`

export async function loadCompany(id: string): Promise<Company> {
  const company = must(await db().from('companies').select(COMPANY_SELECT).eq('id', id).maybeSingle<Company>())
  if (!company) throw notFound('company not found')
  return company
}

/** Owners and admins work a company; an unowned company is fair game for anyone. */
export function assertCanWork(member: Member, company: Company) {
  if (member.role === 'admin' || !company.owner_id || company.owner_id === member.id) return
  throw forbidden('this company belongs to another member — ask them or an admin to reassign it')
}

export async function logActivity(a: {
  company_id: string | null
  actor_id: string
  type: ActivityType
  contact_id?: string | null
  from_stage?: Stage | null
  to_stage?: Stage | null
  body?: string | null
}) {
  must(await db().from('activities').insert(a))
}

/** Stage the company should move to when a touch is logged, if it is behind. */
export function stageAfterTouch(current: Stage, touch: ActivityType): Stage | null {
  const order: Stage[] = ['sourced', 'contacted', 'replied', 'meeting', 'proposal', 'won']
  const target: Stage | null =
    touch === 'email_sent' || touch === 'linkedin' || touch === 'call' ? 'contacted' : touch === 'meeting' ? 'meeting' : null
  if (!target || current === 'lost') return null
  return order.indexOf(current) < order.indexOf(target) ? target : null
}

export async function revealsToday(memberId: string): Promise<number> {
  const { count } = await db()
    .from('apollo_usage')
    .select('id', { count: 'exact', head: true })
    .eq('actor_id', memberId)
    .eq('kind', 'person_reveal')
    .gte('created_at', startOfDay().toISOString())
  return count ?? 0
}
