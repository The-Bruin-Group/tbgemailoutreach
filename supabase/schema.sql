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
  weekly_goal_contacted  int not null default 10 check (weekly_goal_contacted >= 0),
  daily_reveal_cap       int not null default 25 check (daily_reveal_cap >= 0),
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
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
