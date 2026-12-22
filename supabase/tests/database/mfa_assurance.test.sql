begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values
  ('81000000-0000-0000-0000-000000000001'),
  ('81000000-0000-0000-0000-000000000002'),
  ('81000000-0000-0000-0000-000000000003');
insert into public.journal_entries (id,user_id,title,body) values
  ('82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','Synthetic private A','Synthetic A words'),
  ('82000000-0000-0000-0000-000000000002','81000000-0000-0000-0000-000000000002','Synthetic private B','Synthetic B words'),
  ('82000000-0000-0000-0000-000000000003','81000000-0000-0000-0000-000000000003','Synthetic private C','Synthetic C words');
insert into public.public_stories (id,user_id,title,body) values
  ('82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','Synthetic public snapshot','Explicitly public words');
insert into public.public_profiles (user_id,username,display_name,visible)
values ('81000000-0000-0000-0000-000000000001','mfa_synthetic','Synthetic profile',false);
insert into auth.mfa_factors (id,user_id,factor_type,status,secret,created_at,updated_at)
values
  ('83000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','totp','verified','synthetic-test-only',now(),now()),
  ('83000000-0000-0000-0000-000000000002','81000000-0000-0000-0000-000000000003','totp','unverified','synthetic-test-only',now(),now());
insert into deardaily_private.moderators(user_id)
values ('81000000-0000-0000-0000-000000000001');
insert into deardaily_private.reports(id,story_id,reporter_id,reason,explanation)
values ('84000000-0000-0000-0000-000000000001','82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000002','other','synthetic test report');

select is((select count(*)::int from pg_policies where schemaname='public' and tablename in ('profiles','user_settings')),10,'two restrictive step-up policies added to the existing account ownership policies');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::int from public.journal_entries where id='82000000-0000-0000-0000-000000000001'),0,'verified-factor account at AAL1 cannot read its private journal');
select throws_ok($$insert into public.journal_entries(id,title,body) values ('82000000-0000-0000-0000-000000000011','Blocked AAL1 insert','Synthetic')$$,'42501',null,'verified-factor account at AAL1 cannot create private journal rows');
select is((select count(*)::int from public.public_stories where id='82000000-0000-0000-0000-000000000001'),1,'explicit public snapshots remain publicly readable at AAL1');
select lives_ok($$update public.public_stories set body='blocked AAL1 edit' where id='82000000-0000-0000-0000-000000000001'$$,'AAL1 public-story update is safely filtered by row-level security');
select is((select body from public.public_stories where id='82000000-0000-0000-0000-000000000001'),'Explicitly public words','AAL1 cannot change an explicit public snapshot');
select is((select count(*)::int from public.public_profiles where username='mfa_synthetic'),0,'factor-protected public profile is not readable at AAL1');
select throws_ok($$select public.my_public_profile()$$,'42501',null,'definer RPC cannot return hidden profile settings at AAL1');
select throws_ok($$select public.my_moderation_notices()$$,'42501',null,'definer RPC cannot return private moderation notices at AAL1');
select throws_ok($$select public.account_storage_usage(null)$$,'42501',null,'definer RPC cannot return private usage at AAL1');
select throws_ok($$select public.set_journal_pin('82000000-0000-0000-0000-000000000001',true)$$,'42501',null,'definer RPC cannot change private pins at AAL1');
select throws_ok($$select public.reserve_journal_media('82000000-0000-0000-0000-000000000001','83000000-0000-0000-0000-000000000011',100)$$,'42501',null,'definer RPC cannot reserve private media at AAL1');
select throws_ok($$select public.moderation_queue()$$,'42501',null,'moderator queue requires AAL2 regardless of enrollment');
select throws_ok($$select public.moderate_report('84000000-0000-0000-0000-000000000001','dismiss','Synthetic test')$$,'42501',null,'moderation action requires AAL2 regardless of enrollment');

select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is((select count(*)::int from public.journal_entries where id='82000000-0000-0000-0000-000000000001'),1,'verified-factor account can read its private journal at AAL2');
select lives_ok($$update public.journal_entries set body='Synthetic AAL2 edit' where id='82000000-0000-0000-0000-000000000001'$$,'verified-factor account can save private writing at AAL2');
select is((select count(*)::int from public.public_profiles where username='mfa_synthetic'),1,'AAL2 can read its public profile row');
select lives_ok($$select public.my_moderation_notices()$$,'gated private notices RPC works at AAL2');
select ok(public.my_public_profile() is not null,'gated profile RPC works at AAL2');
select ok(public.account_storage_usage(null) is not null,'gated usage RPC works at AAL2');
select lives_ok($$select public.set_journal_pin('82000000-0000-0000-0000-000000000001',true)$$,'gated pin RPC works at AAL2');
select lives_ok($$select public.reserve_journal_media('82000000-0000-0000-0000-000000000001','83000000-0000-0000-0000-000000000011',100)$$,'gated private media reservation works at AAL2');
select lives_ok($$select public.moderation_queue()$$,'authorized moderator can read queue at AAL2');
select lives_ok($$select public.moderate_report('84000000-0000-0000-0000-000000000001','dismiss','Synthetic test')$$,'authorized moderator can resolve report at AAL2');

select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select ok(public.deardaily_mfa_gate_satisfied(),'account without a verified factor keeps the AAL1 experience');
select is((select count(*)::int from public.journal_entries where id='82000000-0000-0000-0000-000000000002'),1,'account without a verified factor can still read its own journal');
select lives_ok($$select public.account_storage_usage(null)$$,'account without a factor can use existing account RPCs');
select lives_ok($$insert into public.journal_entries(id,title,body) values ('82000000-0000-0000-0000-000000000012','No factor AAL1','Synthetic')$$,'account without a factor can continue writing at AAL1');

select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}',true);
select ok(public.deardaily_mfa_gate_satisfied(),'unverified factor does not count as enrolled MFA');
select is((select count(*)::int from public.journal_entries where id='82000000-0000-0000-0000-000000000003'),1,'account with only an unverified factor retains AAL1 journal access');
select lives_ok($$insert into public.journal_entries(id,title,body) values ('82000000-0000-0000-0000-000000000013','Unverified factor AAL1','Synthetic')$$,'account with only an unverified factor retains AAL1 writing');

reset role;
select * from finish();
rollback;
