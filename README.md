# TBG Sourcing

Client-sourcing tracker for The Bruin Group's sourcing committee. Members find prospect
companies through the committee's shared Apollo seat, claim them, unlock decision-maker
emails, and log every email they send. The headline goal is **30 emails a week** per member;
the dashboard shows each member's output against it. Steps for members are on **Log an email**
(`/log`).

**Stack:** Next.js 16 (App Router) on Vercel · Supabase (Google sign-in + Postgres) · Apollo.io API.

Like the TBG ATS, the browser never touches the database: every read/write goes through
`src/app/api/*`, which checks the caller's committee membership first and then uses the
service-role key. RLS is on with no policies as a backstop.

## Setup

1. **Supabase** — create a project, then run `supabase/schema.sql` in the SQL editor.
   A database created from the original schema needs `supabase/migrations/002_email_goal_and_credit_caps.sql`
   run once instead, followed by `supabase/migrations/003_mail_merge.sql`.
2. **Google sign-in** — in Google Cloud Console create an OAuth client (Web), with
   authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
   Paste the client ID/secret into Supabase → Authentication → Providers → Google.
3. **Supabase URL config** — Authentication → URL Configuration: Site URL = your Vercel URL;
   add `http://localhost:3000/**` and `https://<your-app>.vercel.app/**` to Redirect URLs.
4. **Env** — copy `.env.example` to `.env.local` and fill it in. Add the same vars in Vercel.
5. `npm install && npm run dev`, sign in with an `ADMIN_EMAILS` account, add the committee on
   **Team & credits**, and set the monthly credit limit and reset day to match your Apollo plan.

## Access

- Nobody gets in unless an admin added their Google email (or it is in `ADMIN_EMAILS`).
- Everyone sees every company (so nobody double-sources); only the owner or an admin can work one.
- Members can claim unassigned companies; only admins reassign.

## Apollo credits

The committee shares one paid Apollo seat, so spending is capped in two places
(`src/lib/credits.ts`). Every credit-spending call is refused with a 429 when it would go
past either cap, and recorded in `apollo_usage` afterwards:

- **Per member, per week** — `members.weekly_credit_cap` (default 75: 30 email reveals
  need ~35 with searching; 75 × 7 members ≈ one Basic seat's ~2,500/month). Lower it if the
  committee grows. Weeks start Monday, Pacific time. 0 = no Apollo access.
- **Committee, per billing cycle** — `team_settings.monthly_credit_limit` (default 2,400, just
  under Basic's ~2,500/month), restarting on `team_settings.cycle_start_day` each month.

Costs: company search 1 credit per page (we fetch Apollo's max of 100 per page), email reveal
1 credit per matched person (counted even when Apollo has no email, to stay conservative),
people search free. Check and insert aren't one transaction, so racing requests at the very
edge of a cap can overshoot by a credit or two.

When a member is out of credits, they can keep sourcing in their own free Apollo account
and log the emails on `/log`.

## Mail merge (Gmail)

On **Send emails** (`/send`) a member connects their own Gmail once, writes or picks a shared
template with merge fields (`{{first_name}}`, `{{company}}`, `{{my_name}}`, … with optional
fallbacks like `{{first_name|there}}`), ticks contacts at companies they own, previews each
email, and sends. Each email goes out from their Gmail (it lands in their Sent folder and
replies come to them), is recorded in `outbound_emails`, and is logged as a "Sent email"
activity, so it counts toward the weekly goal and moves the company to Contacted.

- **Connecting** is our own OAuth flow (`/api/gmail/connect` → Google → `/api/gmail/callback`),
  separate from sign-in, asking only for `gmail.send` + the email address. Members can connect
  a different Google account from the one they sign in with.
- **Tokens** are AES-256-GCM encrypted with `GMAIL_TOKEN_KEY` before they're stored.
  Disconnecting revokes access at Google and deletes them.
- **Safety**: the server re-merges every email from the saved contact; a merge field with no
  value and no fallback blocks that one email. Each send carries a browser-generated
  `client_id` (unique in the table), so retries never double-send. Each member's daily cap is
  `members.daily_email_limit` (default 50, admin-editable on the Team page, max 400; Pacific day). The browser sends one at a time with a 1.5s gap, and stops the batch on
  sender-level errors (expired connection, daily limit, Gmail refusing).
- **Google setup** (Cloud Console, the project that owns the OAuth client):
  1. APIs & Services → Library → enable the **Gmail API**.
  2. OAuth consent screen → Data access → add the scope `.../auth/gmail.send`.
  3. Credentials → the Web client → add redirect URIs
     `https://<your-app>/api/gmail/callback` and `http://localhost:3000/api/gmail/callback`.
  4. While the app is in **Testing**, add each member's sending Google account as a test user.
     Google expires test-mode refresh tokens after **7 days**, so members reconnect weekly
     (the app detects this and shows a Reconnect button). Publishing the app removes that,
     but `gmail.send` is a sensitive scope, so it needs Google's verification first.
  5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GMAIL_TOKEN_KEY` locally and in Vercel.

## API

| Method | Path | What |
| --- | --- | --- |
| GET | `/auth/callback` | OAuth code → session cookie |
| POST | `/auth/signout` | Sign out |
| GET | `/api/me` | Current member |
| GET | `/api/members` | Active roster |
| GET / DELETE | `/api/gmail` | Caller's Gmail connection + sent today · disconnect (revokes at Google) |
| GET | `/api/gmail/connect`, `/api/gmail/callback` | Connect Gmail (OAuth, separate from sign-in) |
| POST | `/api/gmail/send` | Merge + send one email to one contact, log it (idempotent on `client_id`) |
| GET / POST | `/api/templates` | Shared email templates |
| PATCH / DELETE | `/api/templates/:id` | Edit/delete (author or admin) |
| GET | `/api/mailmerge/recipients` | Contacts with email at the caller's companies, with last-emailed date |
| GET | `/api/credits` | Caller's credits left this week + committee's this cycle |
| POST | `/api/apollo/companies/search` | Apollo org search (1 credit/page), tagged with who already has each result |
| POST | `/api/apollo/people/search` | Decision-makers at a pipeline company (free) |
| POST | `/api/apollo/people/reveal` | Unlock email, save as contact (1 credit) |
| GET | `/api/companies?owner=me\|all\|unowned\|<id>&stage=&q=` | Pipeline |
| POST | `/api/companies` | Add company (409 + owner if duplicate by domain) |
| GET / PATCH / DELETE | `/api/companies/:id` | Detail · stage/owner/next step/notes · delete (admin) |
| POST | `/api/companies/:id/contacts` | Add contact |
| POST | `/api/companies/:id/activities` | Log email/LinkedIn/call/meeting/note; auto-advances stage |
| DELETE | `/api/contacts/:id` | Remove contact |
| GET | `/api/stats?range=week\|last_week\|30d\|all&followups=me\|all` | Scoreboard, funnel, follow-ups |
| GET | `/api/activity?actor=&limit=` | Activity feed |
| GET / POST | `/api/admin/members` | Roster · add member by email |
| PATCH | `/api/admin/members/:id` | Role, weekly goals, weekly credit cap, deactivate |
| GET | `/api/admin/usage?range=` | Apollo credits per member |
| GET / PATCH | `/api/admin/settings` | Committee monthly credit limit and reset day |

## How output is counted

Per member, in the chosen range: **emails** = every "Sent email" they logged, follow-ups
included (goal: `weekly_goal_emails`, default 30); **sourced** = companies they added; **contacted** = distinct
companies they logged an email/LinkedIn/call on; **replies / meetings / signed** = stage moves
they made. Weeks start Monday, Pacific time.
