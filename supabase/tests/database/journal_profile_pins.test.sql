begin;
set local search_path = public, extensions;
select plan(12);
insert into auth.users(id) values
('12000000-0000-0000-0000-000000000001'),('12000000-0000-0000-0000-000000000002');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
insert into public.public_profiles(username,display_name,visible)
values('synthetic_pins','Synthetic Pins',true);
insert into public.journal_entries(id,title,body)
select ('22000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'Entry '||i,'Test body'
from generate_series(1,7) as i;
insert into public.public_stories(id,user_id,title,body,public_username)
select id,auth.uid(),title,body,'synthetic_pins' from public.journal_entries;
select lives_ok($$select public.set_journal_pin('22000000-0000-0000-0000-000000000002',true)$$,'owner pins private entry');
select is((public.private_journal_page('',null,null,'title',0)->0->>'title'),'Entry 2','private pin precedes title sort');
select is((public.private_journal_page('Entry 1',null,null,'title',0)->0->>'title'),'Entry 1','search filters pins too');
select ok((select pinned_at is null from public.public_stories where id='22000000-0000-0000-0000-000000000002'),'private pin never affects public pin');
select lives_ok($$select public.set_profile_story_pin('22000000-0000-0000-0000-000000000004',true)$$,'owner pins attributed publication separately');
select public.set_journal_pin(id,true) from public.journal_entries order by id limit 6;
select lives_ok($$select public.set_journal_pin('22000000-0000-0000-0000-000000000007',true)$$,'private journal can preserve a seventh pin during local-journal copy');
select public.set_profile_story_pin(id,true) from public.journal_entries order by id limit 6;
select throws_ok($$select public.set_profile_story_pin('22000000-0000-0000-0000-000000000007',true)$$,'54000',null,'public pin count independently capped');
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*)::int from public.private_journal_pins),0,'private pins hidden from another account');
select throws_ok($$select public.set_profile_story_pin('22000000-0000-0000-0000-000000000004',false)$$,'42501',null,'other accounts cannot change public pins');
set local role anon;
select ok((select pinned_at is not null from public.public_stories where id='22000000-0000-0000-0000-000000000004'),'public visitors can see the indicator');
select throws_ok($$select public.set_journal_pin('22000000-0000-0000-0000-000000000002',false)$$,'42501',null,'anonymous pin mutation denied');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
delete from public.public_stories where id='22000000-0000-0000-0000-000000000004';
insert into public.public_stories(id,user_id,title,body,public_username)
values('22000000-0000-0000-0000-000000000004',auth.uid(),'Republished','Test body','synthetic_pins');
select ok((select pinned_at is null from public.public_stories where id='22000000-0000-0000-0000-000000000004'),'republishing after unpublish does not restore a pin');
select * from finish();
rollback;
