import { db } from '@/lib/supabase/admin'
import { must, notFound, route } from '@/lib/http'
import { assertCanWork, loadCompany } from '@/lib/pipeline'

/** DELETE /api/contacts/:id — remove a contact (owner of the company or admin). */
export const DELETE = route<{ id: string }>(async ({ member, params }) => {
  const { data: contact } = await db().from('contacts').select('id, company_id').eq('id', params.id).maybeSingle()
  if (!contact) throw notFound('contact not found')
  assertCanWork(member, await loadCompany(contact.company_id))
  must(await db().from('contacts').delete().eq('id', contact.id))
  return { ok: true }
})
