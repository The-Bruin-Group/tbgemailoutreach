import { route } from '@/lib/http'
import { creditStatus } from '@/lib/credits'

/** GET /api/credits — the caller's Apollo credits left this week and the committee's this cycle. */
export const GET = route(async ({ member }) => creditStatus(member))
