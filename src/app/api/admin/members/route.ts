import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, must, route } from '@/lib/http'
import type { Member } from '@/lib/types'

/** GET /api/admin/members — full roster including inactive members. */
export const GET = route(
  async () => ({ members: must(await db().from('members').select('*').order('created_at')) as Member[] }),
  { admin: true },
)

const Invite = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().max(100).nullish(),
  role: z.enum(['admin', 'member']).default('member'),
})

/** POST /api/admin/members — add someone to the committee by Google email. */
export const POST = route(
  async ({ req }) => {
    const input = await body(req, Invite)
    const member = must(await db().from('members').insert(input).select('*').single<Member>())
    return Response.json({ member }, { status: 201 })
  },
  { admin: true },
)
