'use client'

import { useState } from 'react'
import { cx } from './ui'

/** Free-text tags: Enter or comma adds one, Backspace on empty removes the last. */
export function TagInput({
  value,
  onChange,
  placeholder,
  suggestions = [],
}: {
  value: string[]
  onChange: (v: string[]) => void
  placeholder?: string
  suggestions?: string[]
}) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => {
    const t = raw.trim()
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...value, t])
    setDraft('')
  }
  const unused = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()))

  return (
    <div>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1.5 focus-within:border-bruin-500">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded bg-bruin-50 py-0.5 pr-1 pl-2 text-[13px] text-bruin-700">
            {t}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== t))} className="rounded px-1 text-bruin-400 hover:text-bruin-800" aria-label={`Remove ${t}`}>
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add(draft)
            } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1))
          }}
          onBlur={() => draft && add(draft)}
          placeholder={value.length ? '' : placeholder}
          className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
      </div>
      {unused.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {unused.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className={cx('rounded px-1.5 py-0.5 text-[12px] text-slate-500 hover:bg-slate-100 hover:text-slate-700')}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
