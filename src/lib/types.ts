// Domain types shared by the API routes and the UI. snake_case matches the database.

export const STAGES = ['sourced', 'contacted', 'replied', 'meeting', 'proposal', 'won', 'lost'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  sourced: 'Sourced',
  contacted: 'Contacted',
  replied: 'Replied',
  meeting: 'Meeting',
  proposal: 'Proposal',
  won: 'Signed',
  lost: 'Closed out',
}

/** Outreach touches a member can log in one click. */
export const TOUCH_TYPES = ['email_sent', 'linkedin', 'call', 'meeting', 'note'] as const
export type TouchType = (typeof TOUCH_TYPES)[number]

export const TOUCH_LABEL: Record<TouchType, string> = {
  email_sent: 'Sent email',
  linkedin: 'LinkedIn message',
  call: 'Call',
  meeting: 'Meeting held',
  note: 'Note',
}

export type ActivityType = TouchType | 'sourced' | 'stage_change' | 'email_revealed' | 'reassigned'

export type Role = 'admin' | 'member'

export interface Member {
  id: string
  user_id: string | null
  email: string
  name: string | null
  avatar_url: string | null
  role: Role
  is_active: boolean
  weekly_goal_sourced: number
  weekly_goal_emails: number
  weekly_credit_cap: number
  /** Emails per day through Send emails (0-400). */
  daily_email_limit: number
  last_seen_at: string | null
  created_at: string
}

export type MemberSummary = Pick<Member, 'id' | 'name' | 'email' | 'avatar_url'>

export const REPLY_SENTIMENTS = ['positive', 'negative'] as const
export type ReplySentiment = (typeof REPLY_SENTIMENTS)[number]

export interface Company {
  id: string
  apollo_org_id: string | null
  name: string
  domain: string | null
  website_url: string | null
  linkedin_url: string | null
  logo_url: string | null
  industry: string | null
  employee_count: number | null
  location: string | null
  short_description: string | null
  stage: Stage
  stage_changed_at: string
  owner_id: string | null
  sourced_by: string | null
  notes: string | null
  next_step: string | null
  next_step_at: string | null
  reply_sentiment: ReplySentiment | null
  created_at: string
  updated_at: string
  owner?: MemberSummary | null
}

export interface Contact {
  id: string
  company_id: string
  apollo_person_id: string | null
  first_name: string | null
  last_name: string | null
  title: string | null
  email: string | null
  email_status: string | null
  linkedin_url: string | null
  revealed_by: string | null
  revealed_at: string | null
  created_at: string
}

export interface Activity {
  id: string
  company_id: string | null
  contact_id: string | null
  actor_id: string | null
  type: ActivityType
  from_stage: Stage | null
  to_stage: Stage | null
  body: string | null
  created_at: string
  actor?: MemberSummary | null
  company?: Pick<Company, 'id' | 'name'> | null
}

/** A company as Apollo returns it, tagged with whether it is already in our pipeline. */
export interface ApolloOrgResult {
  apollo_org_id: string
  name: string
  domain: string | null
  website_url: string | null
  linkedin_url: string | null
  logo_url: string | null
  industry: string | null
  employee_count: number | null
  location: string | null
  short_description: string | null
  in_pipeline: { company_id: string; owner: MemberSummary | null } | null
}

export interface ApolloPersonResult {
  apollo_person_id: string
  first_name: string | null
  last_name: string | null
  title: string | null
  has_email: boolean
  saved_contact_id: string | null
}

export interface MemberStats {
  member: MemberSummary & { weekly_goal_sourced: number; weekly_goal_emails: number }
  /** Every logged email counts, follow-ups included. */
  emails: number
  sourced: number
  contacted: number
  replied: number
  meetings: number
  won: number
  last_active_at: string | null
}

export interface StatsResponse {
  range: { from: string; to: string; label: string }
  members: MemberStats[]
  funnel: Record<Stage, number>
  followups: (Pick<Company, 'id' | 'name' | 'stage' | 'next_step' | 'next_step_at' | 'stage_changed_at'> & {
    owner: MemberSummary | null
    reason: 'due' | 'stale'
  })[]
}

export interface TeamSettings {
  monthly_credit_limit: number
  cycle_start_day: number
}

/** Apollo credits left for the caller this week, and for the committee this billing cycle. */
export interface CreditStatus {
  member: { used: number; cap: number; left: number; resets_at: string }
  team: { used: number; limit: number; left: number; cycle_start: string; resets_at: string }
  /** What the caller can actually spend right now: the smaller of the two. */
  available: number
}

export interface EmailTemplate {
  id: string
  name: string
  subject: string
  body: string
  created_by: string | null
  is_default: boolean
  audience: 'startup' | 'midsize' | 'enterprise' | null
  created_at: string
  updated_at: string
  creator?: MemberSummary | null
}

export interface PortfolioStatus {
  portfolio: { filename: string; size: number; updated_at: string } | null
  warn_bytes: number
  max_bytes: number
}

/** A contact that can go into a mail-merge batch. */
export interface MergeRecipient {
  id: string
  company_id: string
  first_name: string | null
  last_name: string | null
  title: string | null
  email: string
  company: { id: string; name: string; stage: Stage; employee_count: number | null }
  last_emailed_at: string | null
}

export interface GmailStatus {
  connection: { email: string; status: 'active' | 'expired'; connected_at: string } | null
  sent_today: number
  daily_limit: number
}

export const HEADCOUNT_RANGES = [
  { label: '1–10', value: '1,10' },
  { label: '11–50', value: '11,50' },
  { label: '51–200', value: '51,200' },
  { label: '201–500', value: '201,500' },
  { label: '501–1k', value: '501,1000' },
  { label: '1k–5k', value: '1001,5000' },
  { label: '5k+', value: '5001,1000000' },
] as const
