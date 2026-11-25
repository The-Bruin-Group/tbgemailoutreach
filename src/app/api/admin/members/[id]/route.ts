import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { badRequest, body, must, route } from '@/lib/http'
import { GMAIL_DAILY_LIMIT_MAX } from '@/lib/gmail'
import type { Member } from '@/lib/types'

const Patch = z.object({
  name: z.string().trim().max(100).nullable().optional(),
  role: z.enum(['admin', 'member']).optional(),
  is_active: z.boolean().optional(),
  weekly_goal_sourced: z.number().int().min(0).max(1000).optional(),
  weekly_goal_emails: z.number().int().min(0).max(1000).optional(),
  weekly_credit_cap: z.number().int().min(0).max(10000).optional(),
  daily_email_limit: z.number().int().min(0).max(GMAIL_DAILY_LIMIT_MAX).optional(),
})

/** PATCH /api/admin/members/:id — role, weekly goals, weekly Apollo credit cap, daily email limit, or deactivate. */
export const PATCH = route<{ id: string }>(
  async ({ req, member, params }) => {
    const input = await body(req, Patch)
    if (params.id === member.id && (input.role === 'member' || input.is_active === false)) {
      throw badRequest("you can't demote or deactivate yourself")
    }
    const updated = must(await db().from('members').update(input).eq('id', params.id).select('*').single<Member>())
    return { member: updated }
  },
  { admin: true },
)
