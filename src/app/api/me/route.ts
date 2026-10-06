import { route } from '@/lib/http'

/** GET /api/me — the signed-in committee member. */
export const GET = route(async ({ member }) => ({ member }))
