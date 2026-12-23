begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values
  ('85000000-0000-0000-0000-000000000001'),
  ('85000000-0000-0000-0000-000000000002');
insert into auth.mfa_factors (id,user_id,factor_type,status,secret,created_at,updated_at)
values ('86000000-0000-0000-0000-000000000001','85000000-0000-0000-0000-000000000001','totp','verified','synthetic-test-only',now(),now());

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"85000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.dd_current_public_identity()$$,'42501',null,'private comment identity is gated for a verified-factor account at AAL1');
select throws_ok($$select public.dd_owner_comment_settings(gen_random_uuid())$$,'42501',null,'private story comment settings are gated at AAL1');
select throws_ok($$select public.dd_set_story_comment_settings(gen_random_uuid(),'off',true)$$,'42501',null,'private story comment preference writes are gated at AAL1');
select throws_ok($$select public.dd_restore_previous_comment_discussion(gen_random_uuid(),gen_random_uuid(),'off',true)$$,'42501',null,'comment discussion recovery is gated at AAL1');
select throws_ok($$select public.dd_comment_viewer_state(gen_random_uuid(),gen_random_uuid(),array[]::uuid[])$$,'42501',null,'account-specific comment viewer state is gated at AAL1');
select throws_ok($$select public.dd_reconcile_comment_request(gen_random_uuid())$$,'42501',null,'private comment request recovery is gated at AAL1');
select throws_ok($$select public.dd_delete_own_comment(gen_random_uuid())$$,'42501',null,'own-comment deletion requires step-up at AAL1');
select throws_ok($$select public.dd_delete_all_my_comments()$$,'42501',null,'bulk comment deletion requires step-up at AAL1');
select throws_ok($$select public.dd_submit_comment_report(gen_random_uuid(),'spam','Synthetic report')$$,'42501',null,'private report submission requires step-up at AAL1');
select throws_ok($$select public.dd_hide_comment(gen_random_uuid())$$,'42501',null,'comment hiding requires step-up at AAL1');
select throws_ok($$select public.dd_block_comment_author(gen_random_uuid())$$,'42501',null,'comment blocking requires step-up at AAL1');
select throws_ok($$select public.dd_my_comment_blocks()$$,'42501',null,'private comment block list is gated at AAL1');
select throws_ok($$select public.dd_unblock_comment_author(gen_random_uuid())$$,'42501',null,'comment unblock requires step-up at AAL1');
select throws_ok($$select public.dd_my_comment_notifications()$$,'42501',null,'private comment notifications are gated at AAL1');
select throws_ok($$select public.dd_mark_comment_notification_read(gen_random_uuid())$$,'42501',null,'private notification state changes require step-up at AAL1');
select throws_ok($$select public.dd_my_comment_subscriptions()$$,'42501',null,'private comment subscriptions are gated at AAL1');
select throws_ok($$select public.dd_set_comment_subscription(gen_random_uuid(),true)$$,'42501',null,'private comment subscription changes require step-up at AAL1');
select throws_ok($$select public.dd_my_comments()$$,'42501',null,'personal comment history is gated at AAL1');
select throws_ok($$select public.dd_export_my_comments()$$,'42501',null,'private comment export is gated at AAL1');

select set_config('request.jwt.claims','{"sub":"85000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.dd_my_comment_blocks()$$,'verified-factor account can open its private comment controls at AAL2');
select lives_ok($$select public.dd_export_my_comments()$$,'verified-factor account can use its private comment export at AAL2');

select set_config('request.jwt.claims','{"sub":"85000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select lives_ok($$select public.dd_current_public_identity()$$,'account without an enrolled factor retains its comment identity access at AAL1');
select lives_ok($$select public.dd_owner_comment_settings(gen_random_uuid())$$,'account without an enrolled factor retains story comment settings access at AAL1');
select lives_ok($$select public.dd_comment_viewer_state(gen_random_uuid(),gen_random_uuid(),array[]::uuid[])$$,'account without an enrolled factor retains viewer state access at AAL1');
select lives_ok($$select public.dd_my_comments()$$,'account without an enrolled factor retains personal comment history at AAL1');
select lives_ok($$select public.dd_export_my_comments()$$,'account without an enrolled factor retains comment export at AAL1');

reset role;
select * from finish();
rollback;
