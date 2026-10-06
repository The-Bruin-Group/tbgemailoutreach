import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'

export default async function NoAccessPage() {
  const session = await getSession()
  if (session.status === 'signed_out') redirect('/login')
  if (session.status === 'ok') redirect('/')

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="font-display text-2xl font-semibold text-bruin-900">You&apos;re not on the committee yet</h1>
        <p className="mt-3 text-slate-500">
          You signed in as <span className="font-medium text-slate-700">{session.email}</span>. Ask an admin to add this
          email on the Team page, then sign in again.
        </p>
        <form action="/auth/signout" method="post" className="mt-6">
          <button className="h-9 rounded-md border border-slate-300 px-4 font-medium text-slate-700 hover:bg-slate-50">
            Use a different account
          </button>
        </form>
      </div>
    </main>
  )
}
