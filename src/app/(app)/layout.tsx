import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { Shell } from '@/components/Shell'

/** Every app screen sits behind a committee membership, checked on the server. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()
  if (session.status === 'signed_out') redirect('/login')
  if (session.status === 'no_access') redirect('/no-access')
  return <Shell member={session.member}>{children}</Shell>
}
