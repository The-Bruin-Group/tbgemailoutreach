import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, must, route } from '@/lib/http'
import { assertCanWork, loadCompany } from '@/lib/pipeline'
import type { Contact } from '@/lib/types'

const Create = z.object({
  first_name: z.string().trim().max(100).nullish(),
  last_name: z.string().trim().max(100).nullish(),
  title: z.string().trim().max(200).nullish(),
  email: z.string().trim().toLowerCase().email().nullish(),
  linkedin_url: z.string().url().nullish(),
})

/** POST /api/companies/:id/contacts — add a contact found outside Apollo (free). */
export const POST = route<{ id: string }>(async ({ req, member, params }) => {
  const input = await body(req, Create)
  const company = await loadCompany(params.id)
  assertCanWork(member, company)
  const contact = must(
    await db()
      .from('contacts')
      .insert({ ...input, company_id: company.id })
      .select('*')
      .single<Contact>(),
  )
  return Response.json({ contact }, { status: 201 })
})
