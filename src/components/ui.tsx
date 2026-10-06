'use client'

import Link from 'next/link'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { STAGE_LABEL, type MemberSummary, type Stage } from '@/lib/types'

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-bruin-800 text-white hover:bg-bruin-900 disabled:bg-slate-300',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:border-slate-400 disabled:text-slate-400',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-800 disabled:text-slate-300',
  danger: 'bg-white text-danger-fg border border-danger/40 hover:bg-danger-bg',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed',
        size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5 text-sm',
        VARIANTS[variant],
        className,
      )}
    >
      {loading && <Spinner className="size-3.5" />}
      {children}
    </button>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(19,26,33,.04)]', className)}>{children}</div>
}

export function CardHeader({ title, action, sub }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
      <div>
        <h2 className="text-[15px] font-semibold text-slate-800">{title}</h2>
        {sub && <p className="mt-0.5 text-[13px] text-slate-500">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-[28px] leading-tight font-semibold tracking-tight text-bruin-900">{title}</h1>
        {sub && <p className="mt-1 text-slate-500">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={cx(
        'h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm placeholder:text-slate-400 focus:border-bruin-500 focus:outline-none',
        className,
      )}
    />
  )
}

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between">
      <span className="text-[12px] font-semibold tracking-wide text-slate-600 uppercase">{children}</span>
      {hint && <span className="text-[12px] text-slate-400">{hint}</span>}
    </div>
  )
}

const STAGE_STYLE: Record<Stage, string> = {
  sourced: 'bg-slate-100 text-slate-600 ring-slate-200',
  contacted: 'bg-bruin-50 text-bruin-700 ring-bruin-200',
  replied: 'bg-info-bg text-info-fg ring-bruin-300',
  meeting: 'bg-bruin-100 text-bruin-800 ring-bruin-300',
  proposal: 'bg-warning-bg text-warning-fg ring-warning/30',
  won: 'bg-gold-100 text-gold-700 ring-gold-300',
  lost: 'bg-white text-slate-400 ring-slate-200',
}
export const STAGE_DOT: Record<Stage, string> = {
  sourced: 'bg-slate-400',
  contacted: 'bg-bruin-400',
  replied: 'bg-bruin-500',
  meeting: 'bg-bruin-700',
  proposal: 'bg-warning',
  won: 'bg-gold-500',
  lost: 'bg-slate-300',
}

export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ring-inset', STAGE_STYLE[stage])}>
      <span className={cx('size-1.5 rounded-full', STAGE_DOT[stage])} />
      {STAGE_LABEL[stage]}
    </span>
  )
}

export function displayName(m?: Pick<MemberSummary, 'name' | 'email'> | null) {
  if (!m) return 'Unassigned'
  return m.name || m.email.split('@')[0]
}

export function Avatar({ member, size = 28 }: { member?: MemberSummary | null; size?: number }) {
  const name = displayName(member)
  const initials = member ? name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() : '–'
  if (member?.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={member.avatar_url} alt="" title={name} width={size} height={size} referrerPolicy="no-referrer" className="shrink-0 rounded-full ring-2 ring-white" />
  }
  return (
    <span
      title={name}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-white', member ? 'bg-bruin-100 text-bruin-700' : 'bg-slate-100 text-slate-400')}
    >
      {initials}
    </span>
  )
}

export function ProgressBar({ value, goal }: { value: number; goal: number }) {
  const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0
  const hit = goal > 0 && value >= goal
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={value} aria-valuemax={goal}>
      <div className={cx('h-full rounded-full transition-all', hit ? 'bg-gold-500' : 'bg-bruin-500')} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx('animate-spin text-current', className ?? 'size-4')} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <p className="font-display text-lg text-slate-700">{title}</p>
      {body && <p className="mt-1 max-w-sm text-slate-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Chip({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'h-7 rounded-full border px-2.5 text-[13px] transition-colors',
        active ? 'border-bruin-500 bg-bruin-50 font-medium text-bruin-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
      )}
    >
      {children}
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('h-7 rounded px-2.5 text-[13px] font-medium transition-colors', value === o.value ? 'bg-bruin-800 text-white' : 'text-slate-600 hover:text-slate-800')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function CompanyLogo({ name, logo, size = 32 }: { name: string; logo?: string | null; size?: number }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" width={size} height={size} className="shrink-0 rounded-md border border-slate-200 bg-white object-contain" />
  }
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.42 }} className="inline-flex shrink-0 items-center justify-center rounded-md bg-slate-100 font-display font-semibold text-slate-500">
      {name[0]?.toUpperCase()}
    </span>
  )
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium text-bruin-600 hover:text-bruin-800 hover:underline">
      {children}
    </Link>
  )
}

export function relTime(iso: string | null | undefined) {
  if (!iso) return '—'
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  const d = Math.floor(s / 86400)
  if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function daysSince(iso: string) {
  return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000))
}
