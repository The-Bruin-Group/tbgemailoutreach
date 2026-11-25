-- Ready-to-send default email, and the TBG portfolio attached to outgoing emails.
-- Run after 003.

begin;

-- One template can be the default that Send emails opens with.
alter table email_templates add column is_default boolean not null default false;
create unique index email_templates_one_default on email_templates (is_default) where is_default;

-- What was attached to each sent email (file names), for the record.
alter table outbound_emails add column attachments text[] not null default '{}';

-- Private bucket for files the app attaches (the portfolio). Only the server, using the
-- service-role key, reads or writes it; there are no storage policies for browser roles.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 20 * 1024 * 1024, array['application/pdf'])
on conflict (id) do nothing;

insert into email_templates (name, subject, body, is_default) values
(
  'Intro — TBG project partnership',
  '{{company}} x The Bruin Group (UCLA)',
  $body$Hi {{first_name|there}},

My name is {{my_first_name}}, and I'm with The Bruin Group, a student-run consulting nonprofit at UCLA. Each quarter, teams of UCLA undergraduates partner with startups and growing companies on a focused project, from market research and financial modeling to growth strategy, data analytics and AI.

We've completed 50+ engagements across 15+ industries, working with organizations like Kaiser Permanente, Newegg, Numerade and Gen.G Esports. I've attached our portfolio with a few past projects and what those clients said about working with us.

I'd love to hear what's on {{company}}'s plate right now and whether there's a project our team could take on for you this coming quarter. Would you be open to a quick 15-minute call in the next week or two?

Best,
{{my_name}}
The Bruin Group | Consulting @ UCLA
thebruingroupconsulting.com$body$,
  true
),
(
  'Follow-up — no reply yet',
  'Re: {{company}} x The Bruin Group (UCLA)',
  $body$Hi {{first_name|there}},

Just following up on my note from last week. Our project teams are lining up partners for this coming quarter, and I think there could be a good fit with {{company}}, whether that's market research, a financial model, or a growth plan you haven't had time to dig into.

I've attached our portfolio again in case it's helpful. If you're not the right person for this, I'd really appreciate a pointer to whoever is.

Best,
{{my_name}}
The Bruin Group | Consulting @ UCLA$body$,
  false
);

commit;
