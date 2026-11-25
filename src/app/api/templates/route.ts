import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, MEMBER_SUMMARY, must, route } from '@/lib/http'
import type { EmailTemplate } from '@/lib/types'

const TEMPLATE_SELECT = `*, creator:members!email_templates_created_by_fkey(${MEMBER_SUMMARY})`

/** GET /api/templates — the committee's shared email templates. */
export const GET = route(async () => ({
  templates: must(await db().from('email_templates').select(TEMPLATE_SELECT).order('name')) as unknown as EmailTemplate[],
}))

const Create = z.object({
  name: z.string().trim().min(1).max(100),
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(20000),
  audience: z.enum(['startup', 'midsize', 'enterprise']).nullable().optional(),
})

/** POST /api/templates — save a new shared template. */
export const POST = route(async ({ req, member }) => {
  const input = await body(req, Create)
  const template = must(
    await db().from('email_templates').insert({ ...input, created_by: member.id }).select(TEMPLATE_SELECT).single(),
  ) as unknown as EmailTemplate
  return Response.json({ template }, { status: 201 })
})
