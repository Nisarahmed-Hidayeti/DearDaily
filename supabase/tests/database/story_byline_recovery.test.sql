begin;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id) values
 ('44000000-0000-0000-0000-000000000001'),
 ('44000000-0000-0000-0000-000000000002');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"44000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$insert into public.public_profiles(username,display_name,visible) values('writer_one','Writer One',true)$$,'owner creates visible profile');
insert into public.journal_entries(id,title,body) values
 ('54000000-0000-0000-0000-000000000001','Private source one','Private words one'),
 ('54000000-0000-0000-0000-000000000002','Private source two','Private words two'),
 ('54000000-0000-0000-0000-000000000003','Private source three','Private words three');
insert into public.public_stories(id,user_id,title,body,public_username) values
 ('54000000-0000-0000-0000-000000000001',auth.uid(),'Attributed story','Public copy one','writer_one'),
 ('54000000-0000-0000-0000-000000000002',auth.uid(),'Anonymous story','Public copy two',null),
 ('54000000-0000-0000-0000-000000000003',auth.uid(),'Legacy anonymous story','Public copy three',null);
select lives_ok($$update public.public_profiles set visible=false where username='writer_one'$$,'profile can be hidden');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000001'),null::text,'hiding removes public byline');
select lives_ok($$update public.public_profiles set visible=true where username='writer_one'$$,'profile can be restored');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000001'),'writer_one','restored profile restores earlier approved story');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000002'),null::text,'intentionally anonymous story remains anonymous');
-- A subsequent explicit anonymous publication update removes prior restore intent.
update public.public_stories set public_username=null where id='54000000-0000-0000-0000-000000000001';
update public.public_profiles set visible=false where username='writer_one';
update public.public_profiles set visible=true where username='writer_one';
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000001'),null::text,'explicitly clearing a byline prevents future automatic restoration');
select is(public.restore_my_public_story_byline('54000000-0000-0000-0000-000000000003'::uuid),'writer_one','owner can explicitly restore a selected legacy story');
reset role;
select is((select count(*)::int from deardaily_private.public_story_attribution_intent),1,'attribution intent stays private and stores no story copies');
set local role authenticated;
select throws_ok($$select * from deardaily_private.public_story_attribution_intent$$,'42501',null,'authenticated users cannot read the private attribution ledger');
select lives_ok($$delete from public.public_profiles where username='writer_one'$$,'deleting a profile preserves previously approved byline intent');
select lives_ok($$insert into public.public_profiles(username,display_name,visible) values('writer_one','Writer One',true)$$,'recreated profile can restore its same approved identity');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000003'),'writer_one','recreated profile restores the story explicitly attributed by its owner');
select lives_ok($$update public.public_profiles set username='writer_one_new' where username='writer_one'$$,'username can be changed');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000003'),null::text,'changing a handle detaches the former identity');
update public.public_profiles set visible=false where username='writer_one_new';
update public.public_profiles set visible=true where username='writer_one_new';
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000003'),null::text,'old handle intent is not silently applied to a changed identity');
select is(public.restore_my_public_story_byline('54000000-0000-0000-0000-000000000003'::uuid),'writer_one_new','owner can explicitly approve the current handle after changing it');
select is((public.restore_my_anonymous_story_bylines()->>'restored')::int,2,'owner can explicitly restore all legacy anonymous public copies');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000001'),'writer_one_new','bulk restoration applies only the current approved handle');
select is((select public_username from public.public_stories where id='54000000-0000-0000-0000-000000000002'),'writer_one_new','legacy anonymous copy is restored only after owner confirmation');
select set_config('request.jwt.claims','{"sub":"44000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select lives_ok($$insert into public.public_profiles(username,display_name,visible) values('writer_two','Writer Two',true)$$,'second owner creates visible profile');
select throws_ok($$select public.restore_my_public_story_byline('54000000-0000-0000-0000-000000000002'::uuid)$$,'22023',null,'another account cannot restore a story byline');
select is((public.restore_my_anonymous_story_bylines()->>'restored')::int,0,'bulk action cannot change another account’s stories');
select set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.restore_my_public_story_byline('54000000-0000-0000-0000-000000000003'::uuid)$$,'42501',null,'signed-out visitors cannot restore a byline');
select throws_ok($$select public.restore_my_anonymous_story_bylines()$$,'42501',null,'signed-out visitors cannot restore bylines');
select * from finish();
rollback;
