# TBG Sourcing

Client-sourcing tracker for The Bruin Group's sourcing committee. Members find prospect
companies through Apollo, claim them, unlock decision-maker emails, and log outreach;
the dashboard shows each member's weekly output against their goals.

**Stack:** Next.js 16 (App Router) on Vercel · Supabase (Google sign-in + Postgres) · Apollo.io API.

Like the TBG ATS, the browser never touches the database: every read/write goes through
`src/app/api/*`, which checks the caller's committee membership first and then uses the
service-role key. RLS is on with no policies as a backstop.

## Setup

1. **Supabase** — create a project, then run `supabase/schema.sql` in the SQL editor.
2. **Google sign-in** — in Google Cloud Console create an OAuth client (Web), with
   authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
   Paste the client ID/secret into Supabase → Authentication → Providers → Google.
3. **Supabase URL config** — Authentication → URL Configuration: Site URL = your Vercel URL;
   add `http://localhost:3000/**` and `https://<your-app>.vercel.app/**` to Redirect URLs.
4. **Env** — copy `.env.example` to `.env.local` and fill it in. Add the same vars in Vercel.
5. `npm install && npm run dev`, sign in with an `ADMIN_EMAILS` account, add the committee on
   **Team & credits**.

## Access

- Nobody gets in unless an admin added their Google email (or it is in `ADMIN_EMAILS`).
- Everyone sees every company (so nobody double-sources); only the owner or an admin can work one.
- Members can claim unassigned companies; only admins reassign.

## API

| Method | Path | What | Apollo credits |
| --- | --- | --- | --- |
| GET | `/auth/callback` | OAuth code → session cookie | |
| POST | `/auth/signout` | Sign out | |
| GET | `/api/me` | Current member | |
| GET | `/api/members` | Active roster | |
| POST | `/api/apollo/companies/search` | Apollo org search, tagged with who already has each result | 1 / page |
| POST | `/api/apollo/people/search` | Decision-makers at a pipeline company | 0 |
| POST | `/api/apollo/people/reveal` | Unlock email, save as contact (daily cap per member) | 1 / email |
| GET | `/api/companies?owner=me\|all\|unowned\|<id>&stage=&q=` | Pipeline | |
| POST | `/api/companies` | Add company (409 + owner if duplicate) | |
| GET / PATCH / DELETE | `/api/companies/:id` | Detail · stage/owner/next step/notes · delete (admin) | |
| POST | `/api/companies/:id/contacts` | Add contact manually | |
| POST | `/api/companies/:id/activities` | Log email/LinkedIn/call/meeting/note; auto-advances stage | |
| DELETE | `/api/contacts/:id` | Remove contact | |
| GET | `/api/stats?range=week\|last_week\|30d\|all&followups=me\|all` | Scoreboard, funnel, follow-ups | |
| GET | `/api/activity?actor=&limit=` | Activity feed | |
| GET / POST | `/api/admin/members` | Roster · add member by email | |
| PATCH | `/api/admin/members/:id` | Role, goals, reveal cap, deactivate | |
| GET | `/api/admin/usage?range=` | Apollo credits per member | |

## How output is counted

Per member, in the chosen range: **sourced** = companies they added; **contacted** = distinct
companies they logged an email/LinkedIn/call on; **replies / meetings / signed** = stage moves
they made. Weeks start Monday, Pacific time.
