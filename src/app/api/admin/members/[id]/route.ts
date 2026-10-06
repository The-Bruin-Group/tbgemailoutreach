import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { badRequest, body, must, route } from '@/lib/http'
import type { Member } from '@/lib/types'

const Patch = z.object({
  name: z.string().trim().max(100).nullable().optional(),
  role: z.enum(['admin', 'member']).optional(),
  is_active: z.boolean().optional(),
  weekly_goal_sourced: z.number().int().min(0).max(1000).optional(),
  weekly_goal_contacted: z.number().int().min(0).max(1000).optional(),
  daily_reveal_cap: z.number().int().min(0).max(1000).optional(),
})

/** PATCH /api/admin/members/:id — role, goals, reveal cap, or deactivate. */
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
