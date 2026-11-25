-- Templates tailored by company size. Send emails lets the sender pick Startup, Mid-size or
-- Large company, opens that audience's template, and can filter recipients to companies of
-- that size (by Apollo headcount). Run after 004.

begin;

-- null = works for any size (e.g. the follow-up).
alter table email_templates add column audience text check (audience in ('startup', 'midsize', 'enterprise'));

-- The generic intro from 004 becomes the startup version (still the default).
update email_templates
   set name = 'Intro — Startup',
       audience = 'startup',
       subject = 'Extra hands for {{company}} this quarter (UCLA consulting)',
       body = $body$Hi {{first_name|there}},

My name is {{my_first_name}}, and I'm with The Bruin Group, a student-run consulting nonprofit at UCLA. We work mostly with startups, and we know the questions that matter most often sit behind whatever is on fire this week.

Each quarter, a team of UCLA undergraduates takes one of those questions off a founder's plate: sizing a new market, building the financial model for a raise, sharpening go-to-market, or digging into the data. Recently we helped Numerade find a 72% brand-awareness gap and turned it into a campus growth plan, built ECGO a financial model for its rewards program, and gave BizHaus a demand analysis and pricing plan to fill the desks at its Costa Mesa coworking space.

I've attached our portfolio with those projects and what our clients said about working with us. Would you be open to a quick 15-minute call to see if there's something we could take on for {{company}} this coming quarter?

Best,
{{my_name}}
The Bruin Group | Consulting @ UCLA
thebruingroupconsulting.com$body$,
       updated_at = now()
 where name = 'Intro — TBG project partnership';

-- The follow-up is a new email, not a reply, so it shouldn't pretend to be one with "Re:".
update email_templates
   set audience = null, subject = 'Following up: {{company}} x The Bruin Group (UCLA)', updated_at = now()
 where name = 'Follow-up — no reply yet';

insert into email_templates (name, audience, subject, body) values
(
  'Intro — Mid-size company',
  'midsize',
  '{{company}} x The Bruin Group: a growth project for next quarter',
  $body$Hi {{first_name|there}},

My name is {{my_first_name}}, and I'm with The Bruin Group, a student-run consulting nonprofit at UCLA. We partner with growing companies on focused, one-quarter projects: the kind of strategic question your team knows matters but rarely has time to dig into.

Our teams of UCLA undergraduates have completed 50+ engagements across 15+ industries, covering market expansion, customer research, financial modeling, data analytics and AI. For Newegg we surveyed ~500 students to build a strategy for growing with students and universities, and Gen.G Esports called working with us "a fantastic experience."

I've attached our portfolio with past projects and client testimonials. Would you be open to a 15-minute call to talk about a growth question {{company}} would like answered this coming quarter?

Best,
{{my_name}}
The Bruin Group | Consulting @ UCLA
thebruingroupconsulting.com$body$
),
(
  'Intro — Large company',
  'enterprise',
  'UCLA consulting project for {{company}}',
  $body$Hi {{first_name|there}},

My name is {{my_first_name}}, and I'm with The Bruin Group, a student-run consulting nonprofit at UCLA. Each quarter we take on a focused, well-scoped project with an established organization: a self-contained research or strategy question that a team of 6–9 UCLA undergraduates can own from kickoff to final recommendations.

We've completed 50+ engagements across 15+ industries. For Kaiser Permanente we interviewed HR business partners across regions to build an expansion roadmap for its Enhanced Manager Services, and for Al Ghurair we mapped its approval processes and delivered a phased AI implementation plan. Our members go on to firms like McKinsey, Bain, BCG, Goldman Sachs and Google, so it's also a good way to get to know strong early-career talent.

I've attached our portfolio with those projects and client testimonials. Would you be open to a short call to see whether there's a question {{company}} would like a team to dig into this coming quarter?

Best,
{{my_name}}
The Bruin Group | Consulting @ UCLA
thebruingroupconsulting.com$body$
);

commit;
