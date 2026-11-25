-- Weekly email goal + per-person and team-wide Apollo credit caps.
-- Run once in the Supabase SQL editor on a database created from the original schema.sql.

begin;

-- The "contacted" goal becomes an emails-sent goal: 30 a week for everyone.
alter table members rename column weekly_goal_contacted to weekly_goal_emails;
alter table members alter column weekly_goal_emails set default 30;
update members set weekly_goal_emails = 30;

-- The daily email-reveal cap becomes a weekly cap on all Apollo credits
-- (company-search pages + email reveals). 0 = no Apollo access. 75/week sizes a
-- 7-person committee to just under one Basic seat (7 × 75 × ~4.3 weeks ≈ 2,260/month).
alter table members drop column daily_reveal_cap;
alter table members add column weekly_credit_cap int not null default 75 check (weekly_credit_cap >= 0);

create index if not exists apollo_usage_created_idx on apollo_usage (created_at desc);

-- Committee-wide monthly ceiling, sized to one Apollo Basic seat (~2,500 credits/month)
-- with a little headroom. The cycle restarts on the day of the month this migration runs,
-- i.e. the day the subscription was bought; change it on the Team page if that's wrong.
create table team_settings (
  id                    boolean primary key default true check (id),
  monthly_credit_limit  int not null default 2400 check (monthly_credit_limit >= 0),
  cycle_start_day       int not null default 1 check (cycle_start_day between 1 and 28),
  updated_at            timestamptz not null default now()
);
insert into team_settings (cycle_start_day)
values (least(28, extract(day from now() at time zone 'America/Los_Angeles')::int));

alter table team_settings enable row level security;
revoke all on team_settings from anon, authenticated;

commit;
