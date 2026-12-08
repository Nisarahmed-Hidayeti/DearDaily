begin;
select plan(7);
insert into auth.users(id) values('41000000-0000-0000-0000-000000000001'),('41000000-0000-0000-0000-000000000002');
insert into public.journal_entries(id,user_id,title,body,mood) values
 ('51000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-000000000001','Synthetic','Private mood remains private','Anxious');
insert into public.public_stories(id,user_id,title,body,public_mood) values
 ('51000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-000000000001','Synthetic','Public story',null);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"41000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$update public.public_stories set public_mood='Anxious' where id='51000000-0000-0000-0000-000000000001'$$,'owner can explicitly share an existing canonical mood');
select throws_ok($$update public.public_stories set public_mood='private category' where id='51000000-0000-0000-0000-000000000001'$$,'23514',null,'only existing moods can be shared');
select set_config('request.jwt.claims','{"sub":"41000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select lives_ok($$update public.public_stories set public_mood='Calm' where id='51000000-0000-0000-0000-000000000001'$$,'other owner update matches no story');
select is((select public_mood from public.public_stories where id='51000000-0000-0000-0000-000000000001'),'Anxious','other owner cannot change shared mood');
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is((select public_mood from public.public_stories where id='51000000-0000-0000-0000-000000000001'),'Anxious','only explicitly shared mood is public');
select is((select count(*)::int from public.public_stories where public_mood is null),0,'no implicit public mood is created');
select throws_ok($$select mood from public.journal_entries$$,'42501',null,'private journal mood remains inaccessible');
select * from finish();
rollback;
