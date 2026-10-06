import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, HttpError, must, route } from '@/lib/http'
import { revealPerson } from '@/lib/apollo'
import { assertCanWork, loadCompany, logActivity, revealsToday } from '@/lib/pipeline'
import type { Contact } from '@/lib/types'

const Input = z.object({
  company_id: z.string().uuid(),
  apollo_person_id: z.string().min(1),
})

/**
 * POST /api/apollo/people/reveal — unlock a person's work email and save them as a
 * contact on the company. Costs 1 Apollo credit when an email is found; capped per
 * member per day (members.daily_reveal_cap). Re-revealing a saved contact is free.
 */
export const POST = route(async ({ req, member }) => {
  const input = await body(req, Input)
  const company = await loadCompany(input.company_id)
  assertCanWork(member, company)

  const { data: already } = await db()
    .from('contacts')
    .select('*')
    .eq('company_id', company.id)
    .eq('apollo_person_id', input.apollo_person_id)
    .maybeSingle<Contact>()
  if (already?.email) return { contact: already, charged: false }

  const used = await revealsToday(member.id)
  if (used >= member.daily_reveal_cap) {
    throw new HttpError(429, `Daily email-reveal limit reached (${member.daily_reveal_cap}). Ask an admin to raise it.`)
  }

  const person = await revealPerson(input.apollo_person_id)
  if (!person) throw new HttpError(404, 'Apollo could not match this person')

  const contact = must(
    await db()
      .from('contacts')
      .upsert(
        {
          company_id: company.id,
          apollo_person_id: input.apollo_person_id,
          ...person,
          revealed_by: member.id,
          revealed_at: new Date().toISOString(),
        },
        { onConflict: 'company_id,apollo_person_id' },
      )
      .select('*')
      .single<Contact>(),
  )

  if (person.email) {
    await db()
      .from('apollo_usage')
      .insert({ actor_id: member.id, kind: 'person_reveal', credits: 1, detail: { company_id: company.id, contact_id: contact.id } })
  }
  await logActivity({
    company_id: company.id,
    contact_id: contact.id,
    actor_id: member.id,
    type: 'email_revealed',
    body: person.email ? `${[person.first_name, person.last_name].filter(Boolean).join(' ')} · ${person.title ?? ''}` : 'No email found',
  })

  return { contact, charged: !!person.email }
})
