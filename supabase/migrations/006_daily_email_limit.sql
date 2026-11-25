-- Per-member daily cap on emails sent through Send emails (was a fixed 50 in code).
-- Admins edit it on the Team page. Capped at 400 to stay under Gmail's own ~500/day limit
-- for regular accounts. Run after 005.

alter table members
  add column daily_email_limit int not null default 50
  check (daily_email_limit between 0 and 400);
