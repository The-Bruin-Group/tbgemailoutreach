import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, forbidden, MEMBER_SUMMARY, must, notFound, route } from '@/lib/http'
import type { EmailTemplate, Member } from '@/lib/types'

const TEMPLATE_SELECT = `*, creator:members!email_templates_created_by_fkey(${MEMBER_SUMMARY})`

/** Templates are shared, but only their author or an admin can change or delete one. */
async function loadEditable(id: string, member: Member) {
  const t = must(await db().from('email_templates').select('id, created_by').eq('id', id).maybeSingle<{ id: string; created_by: string | null }>())
  if (!t) throw notFound('template not found')
  if (member.role !== 'admin' && t.created_by !== member.id) throw forbidden('only the author or an admin can change this template')
  return t
}

const Patch = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  subject: z.string().trim().min(1).max(300).optional(),
  body: z.string().trim().min(1).max(20000).optional(),
  audience: z.enum(['startup', 'midsize', 'enterprise']).nullable().optional(),
  /** Make this the template Send emails opens with (admins only). */
  is_default: z.literal(true).optional(),
})

/** PATCH /api/templates/:id — edit a template (author or admin). */
export const PATCH = route<{ id: string }>(async ({ req, member, params }) => {
  const input = await body(req, Patch)
  await loadEditable(params.id, member)
  if (input.is_default) {
    if (member.role !== 'admin') throw forbidden('only admins can change the default template')
    must(await db().from('email_templates').update({ is_default: false }).eq('is_default', true))
  }
  const template = must(
    await db()
      .from('email_templates')
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq('id', params.id)
      .select(TEMPLATE_SELECT)
      .single(),
  ) as unknown as EmailTemplate
  return { template }
})

/** DELETE /api/templates/:id — delete a template (author or admin). Past sends keep their copy. */
export const DELETE = route<{ id: string }>(async ({ member, params }) => {
  await loadEditable(params.id, member)
  must(await db().from('email_templates').delete().eq('id', params.id))
  return { ok: true }
})
