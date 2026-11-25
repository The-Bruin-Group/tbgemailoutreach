'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createContext, useContext, type ReactNode } from 'react'
import type { Member } from '@/lib/types'
import { Avatar, cx, displayName } from './ui'

const MemberContext = createContext<Member | null>(null)
export function useMember(): Member {
  const m = useContext(MemberContext)
  if (!m) throw new Error('useMember outside Shell')
  return m
}

const NAV = [
  { href: '/', label: 'Dashboard', icon: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10' },
  { href: '/source', label: 'Find companies', icon: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.35-4.35' },
  { href: '/send', label: 'Send emails', icon: 'M22 2 11 13M22 2l-7 20-4-9-9-4z' },
  { href: '/log', label: 'Log an email', icon: 'M4 6h16v12H4zM4 7l8 6 8-6' },
  { href: '/pipeline', label: 'Pipeline', icon: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z' },
]
const ADMIN_NAV = [{ href: '/team', label: 'Team & credits', icon: 'M16 11a4 4 0 1 0-8 0M3 20a7 7 0 0 1 18 0' }]

export function Shell({ member, children }: { member: Member; children: ReactNode }) {
  const path = usePathname()
  const items = member.role === 'admin' ? [...NAV, ...ADMIN_NAV] : NAV
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href) || (href === '/pipeline' && path.startsWith('/companies')))

  return (
    <MemberContext.Provider value={member}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-bruin-900 text-bruin-100 md:flex">
          <div className="px-5 pt-6 pb-8">
            <p className="font-display text-xl font-semibold text-white">The Bruin Group</p>
            <p className="text-[12px] tracking-[0.14em] text-bruin-300 uppercase">Client sourcing</p>
          </div>
          <nav className="flex-1 space-y-0.5 px-3">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cx(
                  'flex h-9 items-center gap-3 rounded-md px-3 text-[14px] transition-colors',
                  active(item.href) ? 'bg-bruin-700/70 font-medium text-white' : 'text-bruin-200 hover:bg-bruin-800 hover:text-white',
                )}
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={item.icon} />
                </svg>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="border-t border-bruin-800 p-3">
            <div className="flex items-center gap-2.5 rounded-md px-2 py-2">
              <Avatar member={member} size={30} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-white">{displayName(member)}</p>
                <p className="truncate text-[12px] text-bruin-300 capitalize">{member.role}</p>
              </div>
              <form action="/auth/signout" method="post">
                <button className="rounded px-1.5 py-1 text-[12px] text-bruin-300 hover:bg-bruin-800 hover:text-white" title="Sign out">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </aside>

        {/* Mobile top bar */}
        <div className="fixed inset-x-0 top-0 z-30 flex h-12 items-center gap-1 overflow-x-auto bg-bruin-900 px-3 md:hidden">
          {items.map((item) => (
            <Link key={item.href} href={item.href} className={cx('shrink-0 rounded px-2.5 py-1 text-[13px]', active(item.href) ? 'bg-bruin-700 text-white' : 'text-bruin-200')}>
              {item.label}
            </Link>
          ))}
        </div>

        <main className="min-w-0 flex-1 px-4 pt-16 pb-12 md:px-10 md:pt-8">{children}</main>
      </div>
    </MemberContext.Provider>
  )
}
