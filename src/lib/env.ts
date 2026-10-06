import 'server-only'

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing environment variable ${name}`)
  return value
}

function list(name: string): string[] {
  return (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

export const env = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: () => required('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  supabaseServiceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  apolloApiKey: () => required('APOLLO_API_KEY'),
  /** Emails that become admins on first sign-in, even if no one has added them yet. */
  adminEmails: () => list('ADMIN_EMAILS'),
  /** Optional: only Google accounts on these domains may sign in at all. Empty = any domain. */
  allowedDomains: () => list('ALLOWED_EMAIL_DOMAINS'),
}
