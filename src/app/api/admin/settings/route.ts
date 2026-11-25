import { z } from 'zod'
import { db } from '@/lib/supabase/admin'
import { body, must, route } from '@/lib/http'
import { teamSettings } from '@/lib/credits'
import type { TeamSettings } from '@/lib/types'

/** GET /api/admin/settings — committee-wide Apollo credit limit and billing-cycle day. */
export const GET = route(async () => ({ settings: await teamSettings() }), { admin: true })

const Patch = z.object({
  monthly_credit_limit: z.number().int().min(0).max(1_000_000).optional(),
  cycle_start_day: z.number().int().min(1).max(28).optional(),
})

/** PATCH /api/admin/settings — change the monthly credit limit or the day the cycle restarts. */
export const PATCH = route(
  async ({ req }) => {
    const input = await body(req, Patch)
    const settings = must(
      await db()
        .from('team_settings')
        .upsert({ id: true, ...input, updated_at: new Date().toISOString() })
        .select('monthly_credit_limit, cycle_start_day')
        .single<TeamSettings>(),
    )
    return { settings }
  },
  { admin: true },
)
