begin;
set local search_path=public,extensions;
select no_plan();

insert into auth.users(id,is_anonymous) values
  ('c1000000-0000-4000-8000-000000000001',false),
  ('c1000000-0000-4000-8000-000000000002',false),
  ('c1000000-0000-4000-8000-000000000003',true),
  ('c1000000-0000-4000-8000-000000000004',false),
  ('c1000000-0000-4000-8000-000000000005',false);
insert into deardaily_private.owners(user_id) values ('c1000000-0000-4000-8000-000000000005');
insert into deardaily_private.moderators(user_id) values ('c1000000-0000-4000-8000-000000000004');

select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid='deardaily_private.comment_rollout'::regclass),'rollout table forces RLS');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid='deardaily_private.comment_discussions'::regclass),'discussion table forces RLS');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid='deardaily_private.story_comments'::regclass),'comment table forces RLS');
select ok(not has_table_privilege('anon','deardaily_private.story_comments','select'),'anonymous role cannot read private comments');
select ok(not has_table_privilege('authenticated','deardaily_private.story_comments','select'),'authenticated role cannot read raw comments');
select ok(not has_column_privilege('anon','public.public_profiles','comment_identity_epoch','select'),'identity epoch is not a public profile column');
select ok(not has_function_privilege('anon','public.dd_post_comment(uuid,uuid,uuid,text,text,uuid,uuid)','execute'),'anonymous HTTP role cannot submit comments');
select ok(not has_function_privilege('anon','public.dd_my_comment_notification_page(timestamptz,uuid,integer)','execute'),'anonymous HTTP role cannot read the private activity inbox');
select ok(not has_function_privilege('anon','public.dd_comment_notifications_unread_count()','execute'),'anonymous HTTP role cannot read private activity counts');
select ok(not has_function_privilege('anon','public.dd_my_comment_notification_target(uuid)','execute'),'anonymous HTTP role cannot resolve an activity comment');
select is((select enabled from deardaily_private.comment_rollout where singleton),false,'global rollout starts off');

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.dd_comments_rollout_enabled(),false,'public rollout check is safe when disabled');
select is(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->>'available','false','closed feature has no public discussion response');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.dd_set_comments_rollout(true)$$,'42501',null,'owner MFA is required to enable global rollout');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.dd_set_comments_rollout(true)$$,'verified owner can enable global rollout');
select is(public.dd_comments_rollout_enabled(),true,'global rollout toggle is confirmed');
reset role;

insert into public.journal_entries(id,user_id,title,body) values
  ('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','Synthetic public story','The private source remains separate.');
insert into public.journal_entries(id,user_id,title,body) values
  ('c2000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000001','Rate-limit fixture','Only synthetic text.');
insert into public.journal_entries(id,user_id,title,body) values
  ('c2000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000002','Blocker-owned fixture','Only synthetic text.');
insert into public.public_stories(id,user_id,title,body) values
  ('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','Synthetic public story','The public snapshot.');
insert into public.public_stories(id,user_id,title,body) values
  ('c2000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000001','Rate-limit fixture','Only synthetic text.');
insert into public.public_stories(id,user_id,title,body) values
  ('c2000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000002','Blocker-owned fixture','Only synthetic text.');
select set_config('test.thread_main',(select id::text from deardaily_private.comment_discussions where story_id='c2000000-0000-4000-8000-000000000001' and active_publication),true);
select set_config('test.thread_rate',(select id::text from deardaily_private.comment_discussions where story_id='c2000000-0000-4000-8000-000000000002' and active_publication),true);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Temporary account','anonymous','c3000000-0000-4000-8000-000000000001')$$,'42501',null,'temporary auth users cannot comment');
select throws_ok($$select public.dd_delete_all_my_comments()$$,'42501',null,'temporary auth users cannot erase permanent-account comments');

select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is(public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'mode','off','new publication discussion starts off');
select set_config('test.thread_main',public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'discussion_id',true);
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Before opt-in','anonymous','c3000000-0000-4000-8000-000000000002')$$,'42501',null,'story cannot receive comments until owner opts in');
select throws_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000001','invalid',false)$$,'22023',null,'invalid per-story policy rejected');
select lives_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000001','both',true)$$,'story owner can choose mixed attribution and notifications');
select lives_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000002','both',false)$$,'second story is independently enabled for isolated rate tests');
select set_config('test.thread_rate',public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000002')->>'discussion_id',true);

select set_config('test.root_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'The writer may join their own story.','anonymous','c3000000-0000-4000-8000-000000000010')->'comment'->>'id'),true);
select is(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid)->>'total_count','1','writer contribution persisted once');
select is((public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'The writer may join their own story.','anonymous','c3000000-0000-4000-8000-000000000010')->'comment'->>'id'),current_setting('test.root_id'),'same request and body reconcile to the original comment');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Changed body','anonymous','c3000000-0000-4000-8000-000000000010')$$,'23505',null,'idempotency key cannot be reused for a different payload');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,U&'\200B\200C','anonymous','c3000000-0000-4000-8000-000000000011')$$,'22023',null,'zero-width-only comments rejected');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,repeat('x',1001),'anonymous','c3000000-0000-4000-8000-000000000012')$$,'22023',null,'comment limit counts Unicode code points');
select lives_ok($$select set_config('test.unicode_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,repeat('🪻',1000),'anonymous','c3000000-0000-4000-8000-000000000013')->'comment'->>'id'),true)$$,'one thousand four-byte Unicode code points are accepted');
select is((select char_length(x->>'body') from jsonb_array_elements(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid)->'roots') x where x->>'id'=current_setting('test.unicode_id')),1000,'Unicode comment length is measured in code points');

-- Isolated account tests exercise the five-per-minute limit on a separate story.
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000005","role":"authenticated"}',true);
select lives_ok($$select set_config('test.rate_first_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 1','anonymous','c3000000-0000-4000-8000-000000000051')->'comment'->>'id'),true)$$,'rate test account can post the first comment');
select lives_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 2','anonymous','c3000000-0000-4000-8000-000000000052')$$,'rate test account can post the second comment');
select lives_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 3','anonymous','c3000000-0000-4000-8000-000000000053')$$,'rate test account can post the third comment');
select lives_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 4','anonymous','c3000000-0000-4000-8000-000000000054')$$,'rate test account can post the fourth comment');
select lives_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 5','anonymous','c3000000-0000-4000-8000-000000000055')$$,'rate test account can post the fifth comment');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 6','anonymous','c3000000-0000-4000-8000-000000000056')$$,'54000',null,'server enforces the five-per-minute limit');
select is((public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Minute limit 1','anonymous','c3000000-0000-4000-8000-000000000051')->'comment'->>'id'),current_setting('test.rate_first_id'),'rate-limited idempotent retry returns the already confirmed comment');

-- Historical fixtures avoid the per-minute guard while checking the daily cap.
reset role;
insert into deardaily_private.story_comments(discussion_id,author_id,body,created_at)
select current_setting('test.thread_rate')::uuid,
  'c1000000-0000-4000-8000-000000000004','Historical rate fixture',now()-interval '1 hour'
from generate_series(1,49);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select set_config('test.daily_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Daily limit fifty','anonymous','c3000000-0000-4000-8000-000000000060')->'comment'->>'id'),true);
select ok(current_setting('test.daily_id') <> '','the fiftieth comment in 24 hours is accepted');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000002',current_setting('test.thread_rate')::uuid,null,'Daily limit fifty one','anonymous','c3000000-0000-4000-8000-000000000061')$$,'54000',null,'server enforces the fifty-per-day limit');

select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok($$insert into public.public_profiles(username,display_name,visible) values('comments_b','Commenter B',true)$$,'named commenter opts in to a visible public profile');
select set_config('test.identity_epoch',public.dd_current_public_identity()->>'identity_epoch',true);
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Named identity must be current','named','c3000000-0000-4000-8000-000000000020','c3000000-0000-4000-8000-000000000099')$$,'42501',null,'stale or forged profile epoch is rejected');
select set_config('test.named_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Named identity must be current','named','c3000000-0000-4000-8000-000000000020',current_setting('test.identity_epoch')::uuid)->'comment'->>'id'),true);
select ok((public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->'roots') @> '[{"author":{"kind":"named","username":"comments_b"}}]'::jsonb,'visible named attribution is rendered from current profile');
select lives_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000003','both',false)$$,'block owner opens a separate synthetic story for the contact check');
select set_config('test.thread_blocker',public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000003')->>'discussion_id',true);
select throws_ok($$select comment_identity_epoch from public.public_profiles$$,'42501',null,'clients cannot select private identity epochs directly');
select set_config('test.block_receipt',public.dd_block_comment_author(current_setting('test.root_id')::uuid)::text,true);
select is(jsonb_array_length(public.dd_my_comment_blocks()),1,'block receipt can be privately reviewed');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,current_setting('test.named_id')::uuid,'Blocked reply','anonymous','c3000000-0000-4000-8000-000000000023')$$,'42501',null,'blocking prevents a reply to the blocker');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000003',current_setting('test.thread_blocker')::uuid,null,'Blocked interaction','anonymous','c3000000-0000-4000-8000-000000000021')$$,'42501',null,'blocking prevents the other account from contacting the blocker on their story');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok($$select public.dd_unblock_comment_author(current_setting('test.block_receipt')::uuid)$$,'block owner can undo a block using its private receipt');
select is(jsonb_array_length(public.dd_my_comment_blocks()),0,'block is removed after the owner uses its receipt');
select lives_ok($$update public.public_profiles set username='comments_c' where username='comments_b'$$,'profile handle change succeeds');
select ok(not ((public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->'roots') @> '[{"author":{"kind":"named"}}]'::jsonb),'old named comment loses its identity after handle change');
select set_config('test.identity_epoch',public.dd_current_public_identity()->>'identity_epoch',true);
select set_config('test.named_recent_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Fresh identity consent.','named','c3000000-0000-4000-8000-000000000022',current_setting('test.identity_epoch')::uuid)->'comment'->>'id'),true);
select lives_ok($$update public.public_profiles set display_name='New visible name',avatar='sun' where username='comments_c'$$,'profile display name and avatar can change');
select ok(not ((public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->'roots') @> '[{"author":{"kind":"named","display_name":"New visible name"}}]'::jsonb),'displayed identity changes detach earlier named attribution pending fresh consent');

-- A public avatar photo is private metadata-backed and requires its own
-- consent epoch: replacing the shared photo must anonymize older named posts.
reset role;
insert into public.profile_image_assets(id,user_id,kind,object_key,status,bytes) values
  ('c4000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002','avatar','profile/c1000000-0000-4000-8000-000000000002/c4000000-0000-4000-8000-000000000001.webp','ready',1),
  ('c4000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002','avatar','profile/c1000000-0000-4000-8000-000000000002/c4000000-0000-4000-8000-000000000002.webp','ready',1);
insert into public.profile_image_copies(id,user_id,asset_id,kind,object_key,bytes) values
  ('c4100000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002','c4000000-0000-4000-8000-000000000001','avatar','profile/c4100000-0000-4000-8000-000000000001.webp',1),
  ('c4100000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002','c4000000-0000-4000-8000-000000000002','avatar','profile/c4100000-0000-4000-8000-000000000002.webp',1);
insert into public.profile_image_settings(user_id,avatar_asset,avatar_copy,version)
values ('c1000000-0000-4000-8000-000000000002','c4000000-0000-4000-8000-000000000001','c4100000-0000-4000-8000-000000000001',1);
select set_config('test.avatar_epoch_before',(select comment_identity_epoch::text from public.public_profiles where user_id='c1000000-0000-4000-8000-000000000002'),true);
select lives_ok($$update public.profile_image_settings set avatar_asset='c4000000-0000-4000-8000-000000000002',avatar_copy='c4100000-0000-4000-8000-000000000002',version=version+1 where user_id='c1000000-0000-4000-8000-000000000002'$$,'changing a publicly shared avatar image succeeds');
select ok((select comment_identity_epoch::text from public.public_profiles where user_id='c1000000-0000-4000-8000-000000000002') <> current_setting('test.avatar_epoch_before'),'changing the public avatar rotates named identity consent');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select x->'author'->>'kind' from jsonb_array_elements(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->'roots') x where x->>'id'=current_setting('test.named_recent_id')),'anonymous','old named attribution is hidden after public avatar change');

select throws_ok($$update public.public_profiles set visible=false where username='comments_c'$$,'23514',null,'profile cannot be hidden');
select is((select jsonb_array_length(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->'roots')),4,'comments remain readable with per-comment attribution controls');

select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select lives_ok($$select public.dd_hide_comment(current_setting('test.named_id')::uuid)$$,'story owner can hide a comment');
select is(jsonb_array_length(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->'roots'),3,'hidden root without replies is omitted from public list');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok($$select public.dd_delete_own_comment(current_setting('test.named_id')::uuid)$$,'comment author can erase a hidden comment');
select is((select x->>'state' from jsonb_array_elements(public.dd_my_comments()->'items') x where x->>'id'=current_setting('test.named_id')),'deleted','author delete leaves an erased audit placeholder');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select lives_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000001','named',true)$$,'story can require named posts');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Anonymous disabled','anonymous','c3000000-0000-4000-8000-000000000030')$$,'42501',null,'named-only policy rejects anonymous posts');
select lives_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000001','paused',false)$$,'owner can pause the conversation while notifications stay on');
select is(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001')->>'mode','paused','paused comments remain readable');
select is(public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'notifications_enabled','true','paused story notifications remain on');
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'Paused','named','c3000000-0000-4000-8000-000000000031',current_setting('test.identity_epoch')::uuid)$$,'42501',null,'paused conversation rejects writes');

select lives_ok($$select public.dd_set_story_comment_settings('c2000000-0000-4000-8000-000000000001','both',true)$$,'owner reopens conversation');
select set_config('test.reply_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,current_setting('test.root_id')::uuid,'A private, one-level reply.','anonymous','c3000000-0000-4000-8000-000000000040')->'comment'->>'id'),true);
select throws_ok($$select public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,current_setting('test.reply_id')::uuid,'No nested replies.','anonymous','c3000000-0000-4000-8000-000000000041')$$,'22023',null,'nested replies are rejected');
select is(jsonb_array_length(public.dd_get_comment_replies('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,current_setting('test.root_id')::uuid)->'replies'),1,'reply paging returns one level');

select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
select set_config('test.activity_comment_id',(public.dd_post_comment('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,null,'A synthetic inbox comment.','anonymous','c3000000-0000-4000-8000-000000000042')->'comment'->>'id'),true);
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
reset role;
select is((select count(*)::int from deardaily_private.comment_notifications n where n.recipient_id='c1000000-0000-4000-8000-000000000001' and n.comment_id=current_setting('test.activity_comment_id')::uuid),1,'anonymous-attribution comment is persisted in the owner inbox');
set local role authenticated;
select lives_ok($tap$select public.dd_set_comment_subscription('c2000000-0000-4000-8000-000000000001',false)$tap$,'legacy notification API cannot disable the always-on inbox');
select is(public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'notifications_enabled','true','comment notifications remain enabled after a legacy opt-out request');
select is((select x->>'body' from jsonb_array_elements(public.dd_my_comment_notification_page()->'items') x where x->>'comment_id'=current_setting('test.activity_comment_id')),'A synthetic inbox comment.','activity shows the visible public comment text');
select is((select x->'author'->>'kind' from jsonb_array_elements(public.dd_my_comment_notification_page()->'items') x where x->>'comment_id'=current_setting('test.activity_comment_id')),'anonymous','anonymous comments remain anonymous in activity');
select is((public.dd_my_comment_notification_target(current_setting('test.activity_comment_id')::uuid)->>'story_title'),'Synthetic public story','activity resolves the original public story');
select ok(not (public.dd_my_comment_notification_page()::text like '%The private source remains separate.%'),'activity never includes the private journal source body');
select ok(public.dd_comment_notifications_unread_count() > 0,'new comment activity contributes to the unread indicator');
select set_config('test.activity_notification_id',(select x->>'id' from jsonb_array_elements(public.dd_my_comment_notification_page()->'items') x where x->>'comment_id'=current_setting('test.activity_comment_id')),true);
select lives_ok($$select public.dd_mark_comment_notification_read(current_setting('test.activity_notification_id')::uuid)$$,'writer can mark their own activity item read');
select ok((select x->>'read_at' is not null from jsonb_array_elements(public.dd_my_comment_notification_page()->'items') x where x->>'comment_id'=current_setting('test.activity_comment_id')),'read state is reflected in the activity page');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
select is(public.dd_my_comment_notification_target(current_setting('test.activity_comment_id')::uuid)::text,null::text,'another account cannot resolve the owner''s activity item');
select is(jsonb_array_length(public.dd_my_comment_notification_page()->'items'),0,'activity feed is isolated to the active story owner');
select throws_ok($$select public.dd_set_comment_subscription('c2000000-0000-4000-8000-000000000001',true)$$,'42501',null,'non-owner cannot change story notifications');

select lives_ok($$select public.dd_submit_comment_report(current_setting('test.root_id')::uuid,'spam','Synthetic test')$$,'another account can report a visible comment');
select throws_ok($$select public.dd_submit_comment_report(current_setting('test.root_id')::uuid,'spam','Duplicate')$$,'23505',null,'duplicate comment reports rejected');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.dd_comment_moderation_queue()$$,'42501',null,'moderator AAL1 session is denied');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select public.dd_comment_moderation_queue()$$,'42501',null,'non-moderator AAL2 session is denied');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal2"}',true);
select is(jsonb_array_length(public.dd_comment_moderation_queue()->'items'),1,'AAL2 backend moderator can review comment report');
select lives_ok($$select public.dd_moderate_comment((public.dd_comment_moderation_queue()->'items'->0->>'report_id')::uuid,'remove','Synthetic moderation test')$$,'moderator can remove reported comment with reason');
select is((select x->>'body' from jsonb_array_elements(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid,'oldest')->'roots') x where x->>'id'=current_setting('test.root_id')),'Comment removed','moderation exposes only a neutral placeholder');
reset role;
select is((select count(*)::int from deardaily_private.comment_moderation_audit where moderator_id='c1000000-0000-4000-8000-000000000004'),1,'moderation action is audited');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal2"}',true);
select ok(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001',null,'oldest',null,null,1)->'next_cursor' is not null,'removed root placeholder keeps a stable pagination cursor');

select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.dd_set_comments_rollout(false)$$,'42501',null,'ordinary users cannot control global rollout');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.dd_set_comments_rollout(false)$$,'verified owner can close global rollout');
select is(public.dd_comments_rollout_enabled(),false,'global rollout closes immediately');
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is(jsonb_array_length(public.dd_comment_viewer_state('c2000000-0000-4000-8000-000000000001',gen_random_uuid(),array[current_setting('test.root_id')::uuid])->'items'),0,'viewer state is scoped to the live story thread');

-- Ordinary unpublish keeps the source entry and hides the detached discussion.
reset role;
select lives_ok($$delete from public.public_stories where id='c2000000-0000-4000-8000-000000000001'$$,'owner unpublishes the public snapshot');
select is((select active_publication from deardaily_private.comment_discussions where story_id='c2000000-0000-4000-8000-000000000001' order by created_at desc limit 1),false,'unpublish detaches the old discussion');
select is((select detached_reason from deardaily_private.comment_discussions where story_id='c2000000-0000-4000-8000-000000000001' order by created_at desc limit 1),'unpublished','unpublish reason is retained privately');
select lives_ok($$insert into public.public_stories(id,user_id,title,body) values('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','Synthetic public story republished','New public snapshot.')$$,'owner republishes the source');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is(public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'mode','off','republished story gets a fresh closed discussion');
select set_config('test.thread_republished',public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'discussion_id',true);
select is(public.dd_get_comment_roots('c2000000-0000-4000-8000-000000000001',current_setting('test.thread_main')::uuid)->>'available','false','new discussion does not attach the previous comments');
select set_config('test.restore_id',public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->'restorable_discussions'->0->>'id',true);
select lives_ok($$select public.dd_restore_previous_comment_discussion('c2000000-0000-4000-8000-000000000001',current_setting('test.restore_id')::uuid,'both',false,true)$$,'owner can explicitly restore an eligible prior conversation');
select set_config('test.thread_main',public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'discussion_id',true);
select is(public.dd_owner_comment_settings('c2000000-0000-4000-8000-000000000001')->>'mode','both','restored conversation uses the owner''s explicit mode');

select is(jsonb_array_length(public.dd_my_comments()->'items'),3,'personal comment export is scoped to current account');
select is(jsonb_array_length(public.dd_export_my_comments()->'items'),2,'private comments export exposes only current account content');
select lives_ok($$select public.dd_delete_all_my_comments()$$,'account holder can erase all own comments');
select is(jsonb_array_length(public.dd_my_comments()->'items'),3,'private tombstone metadata remains available to its account holder');
select is((select count(*)::int from jsonb_array_elements(public.dd_my_comments()->'items') x
  where x->>'body' is null and x->>'attribution_mode'='anonymous'),
  3,'account-wide erase scrubs all comment text and public attribution');
select ok((select count(*)::int from jsonb_array_elements(public.dd_my_comments()->'items') x where x->>'state'='removed')=1
  and (select count(*)::int from jsonb_array_elements(public.dd_my_comments()->'items') x where x->>'state'='deleted')=2,
  'account erasure preserves moderator-removal state and marks remaining comments deleted');
select is(jsonb_array_length(public.dd_export_my_comments()->'items'),0,'erased content is excluded from the private comment export');

reset role;
delete from auth.users where id='c1000000-0000-4000-8000-000000000002';
delete from auth.users where id='c1000000-0000-4000-8000-000000000004';
select is((select count(*)::int from deardaily_private.story_comments where author_id='c1000000-0000-4000-8000-000000000003'),0,'temporary account created no comment');
select is((select count(*)::int from deardaily_private.story_comments where id=current_setting('test.named_id')::uuid and body is null and author_id is null and state='deleted' and attribution_mode='anonymous'),1,'account deletion scrubs retained comment text and account link');
select is((select count(*)::int from deardaily_private.story_comments where id=current_setting('test.daily_id')::uuid and body is null and author_id is null and state='deleted' and attribution_mode='anonymous'),1,'account deletion also scrubs live anonymous comment text and link');
select * from finish();
rollback;
