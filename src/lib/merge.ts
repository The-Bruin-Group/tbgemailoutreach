// Mail-merge rendering, shared by the browser preview and the server (which re-renders
// before sending, so what goes out is always computed from the saved contact).

export const MERGE_FIELDS = [
  { key: 'first_name', label: 'First name' },
  { key: 'last_name', label: 'Last name' },
  { key: 'full_name', label: 'Full name' },
  { key: 'title', label: 'Job title' },
  { key: 'company', label: 'Company' },
  { key: 'my_name', label: 'Your name' },
  { key: 'my_first_name', label: 'Your first name' },
] as const
export type MergeField = (typeof MERGE_FIELDS)[number]['key']
export type MergeVars = Record<MergeField, string | null>

const TOKEN = /\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/g

export function mergeVars(
  contact: { first_name: string | null; last_name: string | null; title: string | null },
  company: { name: string },
  me: { name: string | null },
): MergeVars {
  const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)
  const first = clean(contact.first_name)
  const last = clean(contact.last_name)
  const myName = clean(me.name)
  return {
    first_name: first,
    last_name: last,
    full_name: [first, last].filter(Boolean).join(' ') || null,
    title: clean(contact.title),
    company: clean(company.name),
    my_name: myName,
    my_first_name: myName ? myName.split(/\s+/)[0] : null,
  }
}

/**
 * Fill {{field}} / {{field|fallback}} tokens. A field with no value and no fallback is
 * reported in `missing` (and left as-is in the text) so the sender can fix it first;
 * an unknown field name is reported in `unknown`.
 */
export function render(template: string, vars: MergeVars): { text: string; missing: string[]; unknown: string[] } {
  const missing = new Set<string>()
  const unknown = new Set<string>()
  const text = template.replace(TOKEN, (whole, name: string, fallback: string | undefined) => {
    if (!(name in vars)) {
      unknown.add(name)
      return whole
    }
    const value = vars[name as MergeField]
    if (value) return value
    if (fallback !== undefined) return fallback.trim()
    missing.add(name)
    return whole
  })
  return { text, missing: [...missing], unknown: [...unknown] }
}

/* ---------- Company-size audiences ---------- */

export const AUDIENCES = [
  { key: 'startup', label: 'Startup', plural: 'startups', max: 50, range: '50 or fewer employees' },
  { key: 'midsize', label: 'Mid-size', plural: 'mid-size companies', max: 1000, range: '51–1,000 employees' },
  { key: 'enterprise', label: 'Large company', plural: 'large companies', max: Infinity, range: 'over 1,000 employees' },
] as const
export type Audience = (typeof AUDIENCES)[number]['key']

/** Which audience a company falls in by headcount (from Apollo), or null if we don't know. */
export function audienceFor(employeeCount: number | null | undefined): Audience | null {
  if (!employeeCount || employeeCount <= 0) return null
  return AUDIENCES.find((a) => employeeCount <= a.max)!.key
}
