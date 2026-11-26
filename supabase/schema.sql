-- TBG Sourcing — full schema. Run once in the Supabase SQL editor on a fresh project.
--
-- The browser never talks to these tables: every read and write goes through the
-- Next.js API routes with the service-role key, after the route has checked who the
-- caller is. RLS is on with no policies and the browser roles are revoked, as a backstop.

create extension if not exists pgcrypto;

create type member_role as enum ('admin', 'member');
create type pipeline_stage as enum ('sourced', 'contacted', 'replied', 'meeting', 'proposal', 'won', 'lost');
create type activity_type as enum (
  'sourced', 'stage_change', 'email_sent', 'linkedin', 'call', 'meeting', 'note', 'email_revealed', 'reassigned'
);
create type usage_kind as enum ('org_search', 'person_reveal');

-- Committee roster. A row is created by an admin (by email) before that person signs in;
-- user_id is bound on their first Google sign-in.
create table members (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid unique references auth.users (id) on delete set null,
  email                  text not null unique check (email = lower(email)),
  name                   text,
  avatar_url             text,
  role                   member_role not null default 'member',
  is_active              boolean not null default true,
  weekly_goal_sourced    int not null default 15 check (weekly_goal_sourced >= 0),
  weekly_goal_emails     int not null default 30 check (weekly_goal_emails >= 0),
  -- Apollo credits this member may spend per week (Mon–Sun, Pacific). 0 = no Apollo access.
  weekly_credit_cap      int not null default 75 check (weekly_credit_cap >= 0),
  -- Emails per day through Send emails (Pacific day). Under Gmail's own ~500/day limit.
  daily_email_limit      int not null default 50 check (daily_email_limit between 0 and 400),
  last_seen_at           timestamptz,
  created_at             timestamptz not null default now()
);

create table companies (
  id                uuid primary key default gen_random_uuid(),
  apollo_org_id     text unique,
  name              text not null,
  domain            text unique check (domain = lower(domain)),
  website_url       text,
  linkedin_url      text,
  logo_url          text,
  industry          text,
  employee_count    int,
  location          text,
  short_description text,
  stage             pipeline_stage not null default 'sourced',
  stage_changed_at  timestamptz not null default now(),
  owner_id          uuid references members (id) on delete set null,
  sourced_by        uuid references members (id) on delete set null,
  notes             text,
  next_step         text,
  next_step_at      date,
  reply_sentiment   text check (reply_sentiment in ('positive', 'negative')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index companies_owner_idx on companies (owner_id);
create index companies_stage_idx on companies (stage);

create table contacts (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies (id) on delete cascade,
  apollo_person_id  text,
  first_name        text,
  last_name         text,
  title             text,
  email             text,
  email_status      text,
  linkedin_url      text,
  revealed_by       uuid references members (id) on delete set null,
  revealed_at       timestamptz,
  created_at        timestamptz not null default now(),
  unique (company_id, apollo_person_id)
);
create index contacts_company_idx on contacts (company_id);

create table activities (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references companies (id) on delete cascade,
  contact_id  uuid references contacts (id) on delete set null,
  actor_id    uuid references members (id) on delete set null,
  type        activity_type not null,
  from_stage  pipeline_stage,
  to_stage    pipeline_stage,
  body        text,
  created_at  timestamptz not null default now()
);
create index activities_created_idx on activities (created_at desc);
create index activities_actor_idx on activities (actor_id, created_at desc);
create index activities_company_idx on activities (company_id, created_at desc);

-- Every Apollo call that spends credits, so spend is attributable per person.
create table apollo_usage (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references members (id) on delete set null,
  kind        usage_kind not null,
  credits     int not null default 1,
  detail      jsonb,
  created_at  timestamptz not null default now()
);
create index apollo_usage_actor_idx on apollo_usage (actor_id, created_at desc);
create index apollo_usage_created_idx on apollo_usage (created_at desc);

-- One row of committee-wide settings. The credit limit stops the whole team before the
-- shared Apollo seat runs dry; the cycle restarts on cycle_start_day each month (Pacific),
-- which should match the day the Apollo subscription renews.
create table team_settings (
  id                    boolean primary key default true check (id),
  monthly_credit_limit  int not null default 2400 check (monthly_credit_limit >= 0),
  cycle_start_day       int not null default 1 check (cycle_start_day between 1 and 28),
  updated_at            timestamptz not null default now()
);
insert into team_settings default values;

-- ---------- Mail merge (Gmail) ----------

-- One Gmail account per member. Tokens are AES-256-GCM encrypted by the app (GMAIL_TOKEN_KEY)
-- before they reach the database, so a database leak alone doesn't expose anyone's mailbox.
create table gmail_connections (
  member_id                uuid primary key references members (id) on delete cascade,
  email                    text not null,
  refresh_token_enc        text not null,
  access_token_enc         text,
  access_token_expires_at  timestamptz,
  -- 'expired' when Google rejects the refresh token (e.g. the 7-day limit while the
  -- Google OAuth app is in Testing mode); the member just reconnects.
  status                   text not null default 'active' check (status in ('active', 'expired')),
  connected_at             timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- Shared across the committee. Merge fields look like {{first_name}} or {{first_name|there}}.
create table email_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  subject     text not null,
  body        text not null,
  created_by  uuid references members (id) on delete set null,
  is_default  boolean not null default false,
  -- Company size the template is written for (Send emails' Startup / Mid-size / Large picker); null = any.
  audience    text check (audience in ('startup', 'midsize', 'enterprise')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- The template Send emails opens with. Starter templates are seeded by migration 004.
create unique index email_templates_one_default on email_templates (is_default) where is_default;

-- Every send attempt. client_id is generated by the browser per recipient per batch, so a
-- retried or double-clicked request can never send the same email twice.
create table outbound_emails (
  id                uuid primary key default gen_random_uuid(),
  client_id         uuid not null unique,
  member_id         uuid references members (id) on delete set null,
  company_id        uuid references companies (id) on delete set null,
  contact_id        uuid references contacts (id) on delete set null,
  template_id       uuid references email_templates (id) on delete set null,
  from_email        text not null,
  to_email          text not null,
  subject           text not null,
  body              text not null,
  status            text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error             text,
  gmail_message_id  text,
  gmail_thread_id   text,
  attachments       text[] not null default '{}',
  created_at        timestamptz not null default now(),
  sent_at           timestamptz
);
-- Private bucket for files the app attaches (the portfolio); server-only, no browser policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 20 * 1024 * 1024, array['application/pdf'])
on conflict (id) do nothing;

create index outbound_emails_member_idx on outbound_emails (member_id, created_at desc);
create index outbound_emails_contact_idx on outbound_emails (contact_id, created_at desc);


create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.stage is distinct from old.stage then
    new.stage_changed_at = now();
  end if;
  return new;
end $$;
create trigger companies_touch before update on companies
  for each row execute function touch_updated_at();

-- Backstop: the browser roles reach nothing.
alter table members      enable row level security;
alter table companies    enable row level security;
alter table contacts     enable row level security;
alter table activities   enable row level security;
alter table apollo_usage enable row level security;
alter table team_settings enable row level security;
alter table gmail_connections enable row level security;
alter table email_templates   enable row level security;
alter table outbound_emails   enable row level security;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
