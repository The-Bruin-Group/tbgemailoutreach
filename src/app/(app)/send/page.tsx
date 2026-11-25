'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { AUDIENCES, audienceFor, MERGE_FIELDS, mergeVars, render, type Audience } from '@/lib/merge'
import type { EmailTemplate, GmailStatus, MergeRecipient, PortfolioStatus } from '@/lib/types'
import { useMember } from '@/components/Shell'
import { Button, Card, CardHeader, cx, EmptyState, Input, Label, PageHeader, relTime, Segmented, Spinner } from '@/components/ui'

const GAP_MS = 1500 // pause between sends so a batch doesn't look like a blast to Gmail

const CONNECT_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Gmail connected. You can send from the app now.' },
  denied: { ok: false, text: 'Gmail wasn’t connected: the Google permission screen was cancelled.' },
  missing_send_scope: {
    ok: false,
    text: 'Gmail wasn’t connected: on Google’s screen, tick the box that lets TBG Sourcing send email on your behalf, then try again.',
  },
  no_refresh_token: { ok: false, text: 'Google didn’t grant lasting access. Try connecting again.' },
  bad_state: { ok: false, text: 'That connection attempt expired. Try connecting again.' },
  error: { ok: false, text: 'Something went wrong connecting Gmail. Try again, or ask an admin.' },
}

type Result = { status: 'sending' | 'sent' | 'failed' | 'unknown'; error?: string; clientId: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`
const fullName = (r: Pick<MergeRecipient, 'first_name' | 'last_name'>) => [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Unnamed'

export default function SendPage() {
  const me = useMember()
  const [gmail, setGmail] = useState<GmailStatus | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [templates, setTemplates] = useState<EmailTemplate[]>([])
  const [templateId, setTemplateId] = useState('')
  const [draft, setDraft] = useState({ name: '', subject: '', body: '' })
  const [recipients, setRecipients] = useState<MergeRecipient[] | null>(null)
  const [filter, setFilter] = useState<'new' | 'all'>('new')
  const [audience, setAudience] = useState<Audience>('startup')
  const [sizeFilter, setSizeFilter] = useState(true)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [results, setResults] = useState<Map<string, Result>>(new Map())
  const [running, setRunning] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [portfolio, setPortfolio] = useState<PortfolioStatus | null>(null)
  const [attachPortfolio, setAttachPortfolio] = useState(true)
  const stop = useRef(false)

  const loadGmail = useCallback(() => api<GmailStatus>('/api/gmail').then(setGmail, (e) => setError(e.message)), [])
  const loadRecipients = useCallback(
    () => api<{ recipients: MergeRecipient[] }>('/api/mailmerge/recipients').then((r) => setRecipients(r.recipients), (e) => setError(e.message)),
    [],
  )

  useEffect(() => {
    loadGmail()
    loadRecipients()
    api<{ templates: EmailTemplate[] }>('/api/templates').then((r) => {
      setTemplates(r.templates)
      // Open with the committee's default email so nobody has to write one from scratch.
      const d = r.templates.find((t) => t.is_default)
      if (d) {
        setTemplateId(d.id)
        setDraft({ name: d.name, subject: d.subject, body: d.body })
        if (d.audience) setAudience(d.audience)
      }
    }, () => {})
    api<PortfolioStatus>('/api/attachments/portfolio').then(setPortfolio, () => {})
    // Read the URL after mount (not during render) so the page stays static-safe.
    const params = new URLSearchParams(window.location.search)
    const result = params.get('gmail')
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (result) setNotice(CONNECT_MESSAGES[result] ?? CONNECT_MESSAGES.error)
    const contact = params.get('contact')
    if (contact) {
      setSelected(new Set([contact]))
      setPreviewId(contact)
      setFilter('all')
    }
    if (result || contact) window.history.replaceState(null, '', '/send')
  }, [loadGmail, loadRecipients])

  /* ---------- Compose ---------- */

  const lastField = useRef<{ el: HTMLInputElement | HTMLTextAreaElement; key: 'subject' | 'body' } | null>(null)

  function insertField(key: string) {
    const target = lastField.current ?? { el: null, key: 'body' as const }
    const token = `{{${key}}}`
    const current = draft[target.key]
    const start = target.el?.selectionStart ?? current.length
    const end = target.el?.selectionEnd ?? current.length
    setDraft((d) => ({ ...d, [target.key]: current.slice(0, start) + token + current.slice(end) }))
    requestAnimationFrame(() => {
      target.el?.focus()
      target.el?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  function pickTemplate(id: string) {
    setTemplateId(id)
    const t = templates.find((x) => x.id === id)
    setDraft(t ? { name: t.name, subject: t.subject, body: t.body } : { name: '', subject: '', body: '' })
  }

  /** Switch company size: load that size's email (the default one if several), keeping unsaved edits only if asked. */
  function chooseAudience(a: Audience) {
    const t = templates.filter((x) => x.audience === a).sort((x, y) => Number(y.is_default) - Number(x.is_default))[0]
    if (t && t.id !== templateId && dirty && !window.confirm('Switch emails? Your unsaved edits to this one will be lost.')) return
    setAudience(a)
    if (t) pickTemplate(t.id)
    setConfirming(false)
  }

  const current = templates.find((t) => t.id === templateId)
  const canEditCurrent = !!current && (me.role === 'admin' || current.created_by === me.id)
  const dirty = current ? current.name !== draft.name || current.subject !== draft.subject || current.body !== draft.body : !!(draft.subject || draft.body)

  async function saveTemplate(asNew: boolean) {
    setError('')
    const payload = {
      name: draft.name.trim() || draft.subject.trim().slice(0, 60) || 'Untitled',
      subject: draft.subject,
      body: draft.body,
      // A new template is filed under the company size currently selected; edits keep theirs.
      ...(asNew || !current ? { audience } : {}),
    }
    try {
      if (!asNew && current) {
        const { template } = await api<{ template: EmailTemplate }>(`/api/templates/${current.id}`, { method: 'PATCH', body: payload })
        setTemplates((ts) => ts.map((t) => (t.id === template.id ? template : t)))
      } else {
        const { template } = await api<{ template: EmailTemplate }>('/api/templates', { body: payload })
        setTemplates((ts) => [...ts, template].sort((a, b) => a.name.localeCompare(b.name)))
        setTemplateId(template.id)
      }
      setDraft((d) => ({ ...d, name: payload.name }))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function makeDefault() {
    if (!current) return
    try {
      const { template } = await api<{ template: EmailTemplate }>(`/api/templates/${current.id}`, { method: 'PATCH', body: { is_default: true } })
      setTemplates((ts) => ts.map((t) => (t.id === template.id ? template : { ...t, is_default: false })))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function deleteTemplate() {
    if (!current || !window.confirm(`Delete the template “${current.name}” for everyone?`)) return
    try {
      await api(`/api/templates/${current.id}`, { method: 'DELETE' })
      setTemplates((ts) => ts.filter((t) => t.id !== current.id))
      pickTemplate('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  /* ---------- Recipients + preview ---------- */

  const merged = useMemo(() => {
    const out = new Map<string, { subject: string; body: string; problems: string[] }>()
    for (const r of recipients ?? []) {
      const vars = mergeVars(r, r.company, me)
      const s = render(draft.subject, vars)
      const b = render(draft.body, vars)
      const problems = [
        ...[...new Set([...s.unknown, ...b.unknown])].map((f) => `unknown field {{${f}}}`),
        ...[...new Set([...s.missing, ...b.missing])].map((f) => `no ${f.replace(/_/g, ' ')}`),
      ]
      out.set(r.id, { subject: s.text, body: b.text, problems })
    }
    return out
  }, [recipients, draft.subject, draft.body, me])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (recipients ?? []).filter(
      (r) =>
        (filter === 'all' || !r.last_emailed_at || selected.has(r.id)) &&
        (!sizeFilter || selected.has(r.id) || [audience, null].includes(audienceFor(r.company.employee_count))) &&
        (!q || [fullName(r), r.email, r.company.name, r.title ?? ''].some((v) => v.toLowerCase().includes(q))),
    )
  }, [recipients, filter, query, selected, sizeFilter, audience])

  const selectedList = (recipients ?? []).filter((r) => selected.has(r.id))
  const ready = selectedList.filter((r) => !merged.get(r.id)?.problems.length && results.get(r.id)?.status !== 'sent')
  const remainingToday = gmail ? Math.max(0, gmail.daily_limit - gmail.sent_today) : 0
  const batch = ready.slice(0, remainingToday)
  const previewR = (recipients ?? []).find((r) => r.id === (previewId ?? selectedList[0]?.id)) ?? null
  const preview = previewR ? merged.get(previewR.id) : null

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
    setPreviewId(id)
    setConfirming(false)
  }
  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.id))

  /* ---------- Send ---------- */

  async function sendBatch() {
    setConfirming(false)
    setRunning(true)
    setError('')
    stop.current = false
    const setResult = (id: string, r: Result) => setResults((m) => new Map(m).set(id, r))

    for (const [i, r] of batch.entries()) {
      if (stop.current) break
      const prev = results.get(r.id)
      // Reuse the id only when we never learned the outcome, so the server can tell us instead of resending.
      const clientId = prev?.status === 'unknown' ? prev.clientId : crypto.randomUUID()
      setResult(r.id, { status: 'sending', clientId })
      setPreviewId(r.id)
      try {
        const res = await api<{ outbound: { status: 'sending' | 'sent' | 'failed'; error: string | null } }>('/api/gmail/send', {
          body: {
            client_id: clientId,
            contact_id: r.id,
            template_id: templateId || null,
            subject: draft.subject,
            body: draft.body,
            attach_portfolio: willAttach,
          },
        })
        const s = res.outbound.status
        setResult(r.id, { status: s === 'sending' ? 'unknown' : s, error: res.outbound.error ?? undefined, clientId })
      } catch (e) {
        if (e instanceof ApiError) {
          setResult(r.id, { status: 'failed', error: e.message, clientId })
          // Problems with the sender, not this recipient: stop the batch rather than fail every email.
          if (e.status === 409 || e.status === 429 || e.status === 502) {
            setError(e.message)
            break
          }
        } else {
          setResult(r.id, { status: 'unknown', error: 'Lost connection. Check your Gmail Sent folder before retrying.', clientId })
          setError('Lost connection to the server. Sending stopped.')
          break
        }
      }
      if (i < batch.length - 1 && !stop.current) await sleep(GAP_MS)
    }
    setRunning(false)
    loadGmail()
    loadRecipients()
  }

  const sentCount = [...results.values()].filter((r) => r.status === 'sent').length
  const willAttach = attachPortfolio && !!portfolio?.portfolio
  const connected = gmail?.connection?.status === 'active'

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Send emails"
        sub="Mail merge from your own Gmail. Every email sent here is logged for you and counts toward your weekly goal."
      />

      {notice && (
        <p className={cx('mb-4 rounded-md px-4 py-3 text-[13px]', notice.ok ? 'bg-success-bg text-success-fg' : 'bg-danger-bg text-danger-fg')}>
          {notice.text}
        </p>
      )}
      {error && <p className="mb-4 rounded-md bg-danger-bg px-4 py-3 text-[13px] text-danger-fg">{error}</p>}

      <GmailCard gmail={gmail} onDisconnected={loadGmail} onError={setError} />

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Compose */}
        <Card>
          <CardHeader title="1. Write the email" sub="Templates are shared with the committee" />
          <div className="space-y-4 px-5 py-4">
            <div>
              <Label hint={AUDIENCES.find((a) => a.key === audience)?.range}>Who are you emailing?</Label>
              <Segmented<Audience> value={audience} onChange={chooseAudience} options={AUDIENCES.map((a) => ({ value: a.key, label: a.label }))} />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Label>Template</Label>
                <select
                  value={templateId}
                  onChange={(e) => pickTemplate(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                >
                  <option value="">New email</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.is_default ? ' (default)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-48 flex-1">
                <Label hint="for saving">Template name</Label>
                <Input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="e.g. Intro — free project" />
              </div>
            </div>

            <div>
              <Label>Subject</Label>
              <Input
                value={draft.subject}
                onFocus={(e) => (lastField.current = { el: e.currentTarget, key: 'subject' })}
                onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                placeholder="Quick question about {{company}}"
              />
            </div>
            <div>
              <Label hint="plain text">Body</Label>
              <textarea
                value={draft.body}
                onFocus={(e) => (lastField.current = { el: e.currentTarget, key: 'body' })}
                onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                rows={12}
                placeholder={'Hi {{first_name|there}},\n\n…\n\nBest,\n{{my_name}}\nThe Bruin Group at UCLA'}
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-[13px] leading-relaxed focus:border-bruin-500 focus:outline-none"
              />
            </div>
            <div>
              <p className="mb-1.5 text-[12px] text-slate-500">Insert a field where your cursor is. Add a fallback with a bar, like {'{{first_name|there}}'}.</p>
              <div className="flex flex-wrap gap-1.5">
                {MERGE_FIELDS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertField(f.key)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-[12px] text-slate-600 hover:border-bruin-300 hover:text-bruin-700"
                  >
                    {`{{${f.key}}}`}
                  </button>
                ))}
              </div>
            </div>
            <p className="rounded-md bg-info-bg px-3 py-2 text-[12px] text-info-fg">
              Gmail doesn’t add your signature to emails sent this way, so put your sign-off in the body.
            </p>
            <AttachmentRow status={portfolio} checked={willAttach} onChange={setAttachPortfolio} isAdmin={me.role === 'admin'} />
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {current && canEditCurrent && (
                <Button size="sm" variant="primary" disabled={!dirty || !draft.subject || !draft.body} onClick={() => saveTemplate(false)}>
                  Save changes
                </Button>
              )}
              <Button size="sm" disabled={!draft.subject || !draft.body} onClick={() => saveTemplate(true)}>
                Save as new template
              </Button>
              {current && me.role === 'admin' && !current.is_default && (
                <Button size="sm" variant="ghost" onClick={makeDefault}>
                  Make default for everyone
                </Button>
              )}
              {current && canEditCurrent && (
                <Button size="sm" variant="ghost" onClick={deleteTemplate}>
                  Delete
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Recipients */}
        <Card className="flex flex-col">
          <CardHeader
            title="2. Pick who gets it"
            sub="Contacts with an email at companies you own"
            action={
              <Segmented<'new' | 'all'>
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'new', label: 'Not emailed yet' },
                  { value: 'all', label: 'All' },
                ]}
              />
            }
          />
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-2.5">
            <input
              type="checkbox"
              aria-label="Select all shown"
              checked={allVisibleSelected}
              onChange={() =>
                setSelected((s) => {
                  const n = new Set(s)
                  visible.forEach((r) => (allVisibleSelected ? n.delete(r.id) : n.add(r.id)))
                  return n
                })
              }
              className="size-4 accent-bruin-700"
            />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, company, email" className="h-8" />
          </div>
          <label className="flex items-center gap-2 border-b border-slate-100 px-5 py-2 text-[12px] text-slate-600">
            <input type="checkbox" checked={sizeFilter} onChange={(e) => setSizeFilter(e.target.checked)} className="size-3.5 accent-bruin-700" />
            Only {AUDIENCES.find((a) => a.key === audience)?.plural} ({AUDIENCES.find((a) => a.key === audience)?.range})
            <span className="text-slate-400">· companies with unknown size always show</span>
          </label>
          {!recipients ? (
            <div className="flex justify-center py-12 text-slate-400">
              <Spinner />
            </div>
          ) : recipients.length === 0 ? (
            <EmptyState
              title="No contacts to email yet"
              body={
                <>
                  Add companies on{' '}
                  <Link href="/source" className="text-bruin-600 hover:underline">
                    Find companies
                  </Link>
                  , then get decision-makers’ emails on each company page.
                </>
              }
            />
          ) : visible.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-slate-500">
              {filter === 'new' ? 'Everyone here has been emailed. Switch to All to send follow-ups.' : 'No matches.'}
            </p>
          ) : (
            <ul className="max-h-[460px] flex-1 divide-y divide-slate-50 overflow-y-auto">
              {visible.map((r) => {
                const problems = merged.get(r.id)?.problems ?? []
                const res = results.get(r.id)
                return (
                  <li key={r.id} className={cx('flex items-start gap-3 px-5 py-2.5', previewR?.id === r.id && 'bg-bruin-50/60')}>
                    <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="mt-1 size-4 accent-bruin-700" disabled={running} />
                    <button type="button" onClick={() => setPreviewId(r.id)} className="min-w-0 flex-1 text-left">
                      <p className="truncate text-[14px] font-medium text-slate-800">
                        {fullName(r)} <span className="font-normal text-slate-500">· {r.company.name}</span>
                      </p>
                      <p className="truncate text-[12px] text-slate-500">
                        {[r.title, r.email].filter(Boolean).join(' · ')}
                        <SizeTag count={r.company.employee_count} selected={audience} />
                        {r.last_emailed_at && <span className="text-slate-400"> · emailed {relTime(r.last_emailed_at)}</span>}
                      </p>
                      {selected.has(r.id) && problems.length > 0 && (
                        <p className="text-[12px] text-warning-fg">Won’t send: {problems.join(', ')}</p>
                      )}
                      {res?.error && <p className="text-[12px] text-danger-fg">{res.error}</p>}
                    </button>
                    {res && <StatusPill status={res.status} />}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Preview + send */}
      <Card className="mt-6">
        <CardHeader
          title="3. Check and send"
          sub={previewR ? `Preview for ${fullName(previewR)} <${previewR.email}>` : 'Pick a recipient to preview their email'}
        />
        {preview && previewR ? (
          <div className="border-b border-slate-100 px-5 py-4">
            <p className="text-[13px] text-slate-500">
              <span className="font-medium text-slate-700">Subject:</span> {preview.subject || <em>empty</em>}
            </p>
            <pre className="mt-3 font-sans text-[14px] leading-relaxed whitespace-pre-wrap text-slate-800">{preview.body || 'Empty body'}</pre>
            {willAttach && portfolio?.portfolio && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-[12px] text-slate-600">
                <span aria-hidden>📎</span> {portfolio.portfolio.filename} · {mb(portfolio.portfolio.size)}
              </p>
            )}
            {preview.problems.length > 0 && (
              <p className="mt-3 rounded-md bg-warning-bg px-3 py-2 text-[12px] text-warning-fg">
                This one won’t send: {preview.problems.join(', ')}. Add the missing info on the{' '}
                <Link href={`/companies/${previewR.company.id}`} className="underline">
                  company page
                </Link>
                , or give the field a fallback.
              </p>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          {running ? (
            <>
              <Spinner />
              <span className="text-[13px] text-slate-600">
                Sending… {sentCount} sent. Keep this tab open.
              </span>
              <Button size="sm" variant="ghost" onClick={() => (stop.current = true)}>
                Stop
              </Button>
            </>
          ) : confirming ? (
            <>
              <span className="text-[13px] text-slate-700">
                Send {batch.length} email{batch.length === 1 ? '' : 's'} from <strong>{gmail?.connection?.email}</strong> now?
              </span>
              <Button size="sm" variant="primary" onClick={sendBatch}>
                Yes, send
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button variant="primary" disabled={!connected || batch.length === 0} onClick={() => setConfirming(true)}>
                Send {batch.length || ''} email{batch.length === 1 ? '' : 's'}
              </Button>
              <span className="text-[12px] text-slate-500">
                {!connected
                  ? 'Connect Gmail above to send.'
                  : selectedList.length === 0
                    ? 'Select recipients on the right.'
                    : [
                        selectedList.length - ready.length > 0 ? `${selectedList.length - ready.length} selected can’t be sent (see why above)` : null,
                        ready.length > remainingToday ? `only ${remainingToday} more allowed today` : null,
                        `${gmail?.sent_today ?? 0} of ${gmail?.daily_limit ?? 0} sent today`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
              </span>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

/** Company headcount, flagged when it doesn't match the company size the email is written for. */
function SizeTag({ count, selected }: { count: number | null; selected: Audience }) {
  const a = audienceFor(count)
  if (!a) return <span className="text-slate-400"> · size unknown</span>
  const label = `${count!.toLocaleString()} employees`
  if (a === selected) return <span className="text-slate-400"> · {label}</span>
  return (
    <span className="text-warning-fg">
      {' '}
      · {label}, looks like a {AUDIENCES.find((x) => x.key === a)!.label.toLowerCase()}
    </span>
  )
}

function AttachmentRow({
  status,
  checked,
  onChange,
  isAdmin,
}: {
  status: PortfolioStatus | null
  checked: boolean
  onChange: (v: boolean) => void
  isAdmin: boolean
}) {
  if (!status) return null
  const p = status.portfolio
  if (!p) {
    return (
      <p className="text-[12px] text-slate-500">
        No portfolio uploaded yet, so emails go out without an attachment.{' '}
        {isAdmin && (
          <Link href="/team" className="text-bruin-600 hover:underline">
            Upload it on the Team page
          </Link>
        )}
      </p>
    )
  }
  return (
    <label className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-bruin-700" />
      Attach <span className="font-medium">{p.filename}</span>
      <span className="text-slate-400">({mb(p.size)})</span>
      <a href="/api/attachments/portfolio?download=1" target="_blank" rel="noreferrer" className="text-[12px] text-bruin-600 hover:underline">
        Preview
      </a>
    </label>
  )
}

function StatusPill({ status }: { status: Result['status'] }) {
  const style = {
    sending: 'bg-info-bg text-info-fg',
    sent: 'bg-success-bg text-success-fg',
    failed: 'bg-danger-bg text-danger-fg',
    unknown: 'bg-warning-bg text-warning-fg',
  }[status]
  const label = { sending: 'Sending', sent: 'Sent', failed: 'Failed', unknown: 'Unsure' }[status]
  return <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium', style)}>{label}</span>
}

function GmailCard({ gmail, onDisconnected, onError }: { gmail: GmailStatus | null; onDisconnected: () => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false)
  if (!gmail) return <Card className="flex justify-center py-6 text-slate-400"><Spinner /></Card>
  const c = gmail.connection

  if (!c || c.status === 'expired') {
    return (
      <Card className="flex flex-wrap items-center gap-4 px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-800">{c ? 'Your Gmail connection expired' : 'Connect your Gmail'}</p>
          <p className="mt-0.5 text-[13px] text-slate-600">
            {c
              ? `Google asks test-stage apps to reconnect every 7 days. Reconnect ${c.email} to keep sending.`
              : 'Emails go out from your own account and land in your Sent folder, so replies come straight to you. If Google says the app isn’t verified, click Advanced → Go to TBG Sourcing, and tick the box allowing it to send email.'}
          </p>
        </div>
        {/* A plain link (full page load): the server redirects the browser on to Google. */}
        <a
          href="/api/gmail/connect"
          className="inline-flex h-9 items-center justify-center rounded-md bg-bruin-800 px-3.5 text-sm font-medium text-white transition-colors hover:bg-bruin-900"
        >
          {c ? 'Reconnect Gmail' : 'Connect Gmail'}
        </a>
      </Card>
    )
  }

  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <span className="size-2 rounded-full bg-success" aria-hidden />
      <p className="text-[13px] text-slate-700">
        Sending as <span className="font-medium text-slate-900">{c.email}</span>
      </p>
      <p className="text-[13px] text-slate-500 tabular">
        {gmail.sent_today} of {gmail.daily_limit} sent today
      </p>
      <button
        disabled={busy}
        onClick={async () => {
          if (!window.confirm(`Disconnect ${c.email}? You can reconnect any time.`)) return
          setBusy(true)
          try {
            await api('/api/gmail', { method: 'DELETE' })
            onDisconnected()
          } catch (e) {
            onError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
        className="ml-auto text-[13px] text-slate-500 hover:text-slate-800"
      >
        Disconnect
      </button>
    </Card>
  )
}
