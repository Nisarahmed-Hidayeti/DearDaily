begin;
set local search_path = public, extensions;
select plan(7);
insert into auth.users(id) values
('12000000-0000-0000-0000-000000000001'),('12000000-0000-0000-0000-000000000002');
insert into public.journal_entries(id,user_id,title,body) values
('22000000-0000-0000-0000-000000000001','12000000-0000-0000-0000-000000000001','Secret marker','Test body'),
('22000000-0000-0000-0000-000000000002','12000000-0000-0000-0000-000000000002','Other secret marker','Test body');
insert into public.public_stories(id,user_id,title,body) values
('22000000-0000-0000-0000-000000000001','12000000-0000-0000-0000-000000000001','Test public marker','Test body');
insert into public.public_profiles(user_id,username,display_name,visible) values
('12000000-0000-0000-0000-000000000001','search_visible','Visible marker',true),
('12000000-0000-0000-0000-000000000002','search_hidden','Hidden marker',false);
set local role anon;
select is(jsonb_array_length(public.search_public_directory('marker')->'stories'),1,'public title is searchable');
select is(jsonb_array_length(public.search_public_directory('marker')->'profiles'),1,'only visible display names match');
select is(jsonb_array_length(public.search_public_directory('secret')->'stories'),0,'private titles never appear publicly');
select throws_ok($$select * from public.search_owned_publications('marker')$$,'42501',null,'anonymous cannot ask for owned stories');
select is(jsonb_array_length(public.search_public_directory('%%')->'stories'),0,'a wildcard is a literal');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is((select count(*)::int from public.search_owned_publications('marker')),1,'owner finds their publication');
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*)::int from public.search_owned_publications('marker')),0,'another account cannot identify the owner via owned search');
select * from finish();
rollback;
