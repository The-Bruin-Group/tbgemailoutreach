import { db } from '@/lib/supabase/admin'
import { must, route } from '@/lib/http'

/** GET /api/members — active roster (for owner pickers and filters). */
export const GET = route(async () => {
  const members = must(
    await db().from('members').select('id, name, email, avatar_url, role').eq('is_active', true).order('name'),
  )
  return { members }
})
