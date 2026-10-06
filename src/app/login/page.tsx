'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createBrowserAuthClient } from '@/lib/supabase/browser'
import { Spinner } from '@/components/ui'

function LoginCard() {
  const params = useSearchParams()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(params.get('error') ? 'Sign-in failed. Try again.' : '')

  async function signIn() {
    setLoading(true)
    setError('')
    const next = params.get('next') ?? '/'
    const { error } = await createBrowserAuthClient().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) {
      setError(error.message)
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
      <p className="text-[12px] font-semibold tracking-[0.14em] text-bruin-500 uppercase">The Bruin Group</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-bruin-900">Client sourcing</h1>
      <p className="mt-2 text-slate-500">Find prospects, track outreach, and see where the committee stands.</p>

      <button
        onClick={signIn}
        disabled={loading}
        className="mt-8 flex h-11 w-full items-center justify-center gap-3 rounded-md border border-slate-300 bg-white font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
      >
        {loading ? (
          <Spinner />
        ) : (
          <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
        )}
        Continue with Google
      </button>
      {error && <p className="mt-3 text-[13px] text-danger-fg">{error}</p>}
      <p className="mt-6 text-[12px] text-slate-400">Committee members only. Ask the VP to add your Google account.</p>
    </div>
  )
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-bruin-50 to-slate-50 px-4">
      <Suspense>
        <LoginCard />
      </Suspense>
    </main>
  )
}
