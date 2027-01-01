begin;
set local search_path=public,extensions;
select no_plan();

insert into auth.users(id) values
  ('d1000000-0000-4000-8000-000000000001'),
  ('d1000000-0000-4000-8000-000000000002'),
  ('d1000000-0000-4000-8000-000000000003');
insert into public.public_profiles(user_id,username,display_name,avatar)
values ('d1000000-0000-4000-8000-000000000001','reader_a','Reader A','moon');
insert into public.public_profiles(user_id,username,display_name,avatar)
values
  ('d1000000-0000-4000-8000-000000000002','writer_b','Writer B','leaf'),
  ('d1000000-0000-4000-8000-000000000003','writer_c','Writer C','sun');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is(public.dd_writer_follow('writer_b',true),true,'reader can follow a visible public writer');
select is(public.dd_writer_follow('writer_b',true),true,'repeating the active follow is idempotent');
select is(public.dd_writer_follow('writer_c',true),true,'reader can follow a second public writer');
select is(public.dd_my_following_page(null,null,1)->'items'->0->>'username','writer_b','following page is alphabetic by public display name');
select ok((public.dd_my_following_page(null,null,1)->>'has_more')::boolean,'following page is bounded and reports another page');
select is(public.dd_my_following_page('Writer B','writer_b',1)->'items'->0->>'username','writer_c','following cursor advances without skipped rows');
select ok(not ((public.dd_my_following_page(null,null,1)->'items'->0) ? 'user_id'),'following response omits private account ids');

select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
insert into public.journal_entries(id,title,body)
values ('d2000000-0000-4000-8000-000000000001','Public story source','Public words');
insert into public.public_stories(id,user_id,title,body)
values ('d2000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000002','Public story','Public words');
reset role;
delete from public.public_profiles
where user_id='d1000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is(jsonb_array_length(public.dd_my_following_page(null,null,20)->'items'),0,'another account cannot retrieve the reader follow list');
select is(jsonb_array_length(public.dd_my_social_notification_page()->'items'),1,'writer receives one private follow notice');
select is(public.dd_my_social_notification_page()->'items'->0->'author'->>'label','A reader','hidden actor identity is anonymized in activity');
select set_config('deardaily.test.notification_id',public.dd_my_social_notification_page()->'items'->0->>'id',true);
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is(jsonb_array_length(public.dd_my_social_notification_page()->'items'),0,'a different account cannot retrieve the writer activity');
select lives_ok($$select public.dd_mark_social_notification_read(current_setting('deardaily.test.notification_id')::uuid)$$,'a different account cannot mark the writer activity read');
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select ok((public.dd_my_social_notification_page()->'items'->0->>'read_at') is null,'cross-account read attempt leaves the recipient notice unread');
select lives_ok($$select public.dd_mark_social_notification_read((public.dd_my_social_notification_page()->'items'->0->>'id')::uuid)$$,'recipient can mark an individual follow notice read');
select ok((public.dd_my_social_notification_page()->'items'->0->>'read_at') is not null,'opening an activity item stores its read state');

reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is(public.dd_writer_follow('writer_b',false),false,'reader can unfollow a writer');
select is(public.dd_writer_follow('writer_b',true),true,'reader can follow again');

select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is(jsonb_array_length(public.dd_my_social_notification_page()->'items'),1,'rapid re-follow is coalesced into the existing notice');
select ok((public.dd_my_social_notification_page()->'items'->0->>'read_at') is not null,'rapid re-follow does not make a read notice unread');

reset role;
update deardaily_private.social_notifications
set created_at=now()-interval '6 minutes'
where recipient_id='d1000000-0000-4000-8000-000000000002'
  and actor_id='d1000000-0000-4000-8000-000000000001'
  and kind='follow';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select public.dd_writer_follow('writer_b',false);
select public.dd_writer_follow('writer_b',true);
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is(jsonb_array_length(public.dd_my_social_notification_page()->'items'),1,'re-follow after cooldown refreshes one existing notice');
select ok((public.dd_my_social_notification_page()->'items'->0->>'read_at') is null,'re-follow after cooldown makes the existing notice unread');

select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is(public.dd_story_like('d2000000-0000-4000-8000-000000000001',true)->>'liked','true','reader can like a public story');
select is(public.dd_story_like('d2000000-0000-4000-8000-000000000001',true)->>'liked','true','repeating an active like is idempotent');
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is((select count(*) from jsonb_array_elements(public.dd_my_social_notification_page()->'items') item where item->>'kind'='like'),1::bigint,'story owner receives one private like notice');
select lives_ok($$select public.dd_mark_social_notification_read((select item->>'id' from jsonb_array_elements(public.dd_my_social_notification_page()->'items') item where item->>'kind'='like')::uuid)$$,'story owner can mark an individual like notice read');
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select public.dd_story_like('d2000000-0000-4000-8000-000000000001',false);
select public.dd_story_like('d2000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is((select count(*) from jsonb_array_elements(public.dd_my_social_notification_page()->'items') item where item->>'kind'='like'),1::bigint,'rapid re-like is coalesced into one notice');
select ok((select item->>'read_at' from jsonb_array_elements(public.dd_my_social_notification_page()->'items') item where item->>'kind'='like') is not null,'rapid re-like preserves a notice already marked read');

reset role;
update deardaily_private.social_notifications
set created_at=now()-interval '6 minutes'
where recipient_id='d1000000-0000-4000-8000-000000000002'
  and actor_id='d1000000-0000-4000-8000-000000000001'
  and story_id='d2000000-0000-4000-8000-000000000001'
  and kind='like';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select public.dd_story_like('d2000000-0000-4000-8000-000000000001',false);
select public.dd_story_like('d2000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is((select count(*) from jsonb_array_elements(public.dd_my_social_notification_page()->'items') item where item->>'kind'='like'),1::bigint,'re-like after cooldown refreshes one existing notice');
select ok((select item->>'read_at' from jsonb_array_elements(public.dd_my_social_notification_page()->'items') item where item->>'kind'='like') is null,'re-like after cooldown makes the existing notice unread');

reset role;
insert into deardaily_private.comment_blocks(blocker_id,blocked_id)
values ('d1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is(jsonb_array_length(public.dd_my_social_notification_page()->'items'),0,'blocked actors are filtered from activity');
reset role;
delete from deardaily_private.comment_blocks
where blocker_id='d1000000-0000-4000-8000-000000000001'
  and blocked_id='d1000000-0000-4000-8000-000000000002';

select ok(not has_table_privilege('anon','deardaily_private.writer_follows','select'),'anonymous role has no direct follow table access');
select ok(not has_table_privilege('authenticated','deardaily_private.writer_follows','select'),'authenticated role has no direct follow table access');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid='deardaily_private.writer_follows'::regclass),'follow storage has forced RLS');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid='deardaily_private.social_notifications'::regclass),'activity storage has forced RLS');

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.dd_my_following_page(null,null,20)$$,'42501',null,'anonymous role cannot call the following list');
select throws_ok($$select count(*) from deardaily_private.social_notifications$$,'42501',null,'anonymous role cannot read private activity rows');
select * from finish();
rollback;
