import { db } from '@/lib/supabase/admin'
import { must, route } from '@/lib/http'
import type { Contact, MergeRecipient, Stage } from '@/lib/types'

/**
 * GET /api/mailmerge/recipients — contacts with an email address at the companies the
 * caller owns, each with when anyone last emailed them, for picking a mail-merge batch.
 */
export const GET = route(async ({ member }) => {
  const companies = must(
    await db().from('companies').select('id, name, stage, employee_count').eq('owner_id', member.id).limit(1000),
  ) as { id: string; name: string; stage: Stage; employee_count: number | null }[]
  if (!companies.length) return { recipients: [] }
  const byId = new Map(companies.map((c) => [c.id, c]))

  const contacts = must(
    await db()
      .from('contacts')
      .select('id, company_id, first_name, last_name, title, email')
      .in('company_id', companies.map((c) => c.id))
      .not('email', 'is', null)
      .limit(5000),
  ) as Pick<Contact, 'id' | 'company_id' | 'first_name' | 'last_name' | 'title' | 'email'>[]

  const lastEmailed = new Map<string, string>()
  if (contacts.length) {
    const sent = must(
      await db()
        .from('activities')
        .select('contact_id, created_at')
        .eq('type', 'email_sent')
        .in('contact_id', contacts.map((c) => c.id))
        .order('created_at', { ascending: false })
        .limit(20000),
    ) as { contact_id: string; created_at: string }[]
    for (const s of sent) if (!lastEmailed.has(s.contact_id)) lastEmailed.set(s.contact_id, s.created_at)
  }

  const recipients: MergeRecipient[] = contacts
    .map((c) => ({ ...c, email: c.email!, company: byId.get(c.company_id)!, last_emailed_at: lastEmailed.get(c.id) ?? null }))
    .sort((a, b) => a.company.name.localeCompare(b.company.name) || (a.first_name ?? '').localeCompare(b.first_name ?? ''))
  return { recipients }
})
