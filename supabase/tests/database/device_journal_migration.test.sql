begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- Synthetic users only; this test is rolled back in full.
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  ('99000000-0000-4000-8000-000000000101','migration-a@example.invalid',null,
    '{"deardaily_device_journal_id":"88000000-0000-4000-8000-000000000001","deardaily_copy_local_journal":true}'::jsonb),
  ('99000000-0000-4000-8000-000000000102','migration-b@example.invalid',now(),
    '{"deardaily_device_journal_id":"88000000-0000-4000-8000-000000000001","deardaily_copy_local_journal":true}'::jsonb),
  ('99000000-0000-4000-8000-000000000103','migration-c@example.invalid',now(),
    '{"deardaily_device_journal_id":"88000000-0000-4000-8000-000000000002","deardaily_copy_local_journal":false}'::jsonb),
  ('99000000-0000-4000-8000-000000000104','migration-d@example.invalid',now(),'{}'::jsonb);

select is((select count(*)::int from deardaily_private.device_journal_signup_intents
  where device_journal_id='88000000-0000-4000-8000-000000000001'),2,
  'signup intents remain privately associated with each actual account creation');
select is((select state from deardaily_private.device_journal_migration_claims
  where device_journal_id='88000000-0000-4000-8000-000000000001'),'eligible',
  'the verified account is eligible before any upload');
select is((select user_id from deardaily_private.device_journal_migration_claims
  where device_journal_id='88000000-0000-4000-8000-000000000001'),
  '99000000-0000-4000-8000-000000000102'::uuid,
  'the first account to verify wins even if another unverified signup happened first');
select is((select state from deardaily_private.device_journal_migration_claims
  where device_journal_id='88000000-0000-4000-8000-000000000002'),'declined',
  'a verified keep-local choice creates a permanent declined receipt');
select ok(not has_table_privilege('authenticated','deardaily_private.device_journal_signup_intents','SELECT'),
  'signup intents are not directly readable by authenticated clients');
select ok(not has_table_privilege('authenticated','deardaily_private.device_journal_migration_claims','SELECT'),
  'migration claims are not directly readable by authenticated clients');
select ok(not has_table_privilege('anon','deardaily_private.device_journal_migration_items','SELECT'),
  'anonymous clients cannot read migration manifests');

-- Account A cannot take the already verified Account B claim. A metadata edit
-- after signup cannot create a new intent or change the original device ID.
reset role;
update auth.users set raw_user_meta_data='{}'::jsonb,email_confirmed_at=now()
where id='99000000-0000-4000-8000-000000000101';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
select throws_ok($$select public.claim_device_journal_migration(
  '88000000-0000-4000-8000-000000000001',1)$$,'42501',null,
  'later verified Account A cannot claim the journal reserved for Account B');
select throws_ok($$select public.device_journal_migration_status(
  '88000000-0000-4000-8000-000000000001')$$,'42501',null,
  'Account A cannot inspect Account B migration state');
reset role;
select is((select count(*)::int from deardaily_private.device_journal_signup_intents
  where user_id='99000000-0000-4000-8000-000000000101'),1,
  'metadata edits after user creation do not replace the recorded signup intent');

-- Account B owns the only eligible copy.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000102","role":"authenticated"}',true);
select is(public.claim_device_journal_migration(
  '88000000-0000-4000-8000-000000000001',1)->>'state','copying',
  'verified Account B reserves its approved local journal before upload');
select is(public.device_journal_migration_status(
  '88000000-0000-4000-8000-000000000001')->>'state','copying',
  'only the claimant can inspect its migration state');
select throws_ok($$select public.finish_device_journal_migration(
  '88000000-0000-4000-8000-000000000001')$$,'55000',null,
  'migration cannot finish before each copy is independently verified');

-- Reserve the whole manifest before inserting its target; target IDs are private
-- and must not collide with rows already in the account journal.
select lives_ok($$select public.reserve_device_journal_migration_items(
  '88000000-0000-4000-8000-000000000001',
  jsonb_build_array(jsonb_build_object(
    'source_entry_id','77000000-0000-4000-8000-000000000001',
    'target_entry_id','66000000-0000-4000-8000-000000000001',
    'source_hash',repeat('a',64),
    'source_updated_at','2026-12-10T12:00:00Z',
    'source_pinned_at','2026-12-10T11:00:00Z',
    'pinned',true)))$$,
  'complete stable source-to-target mapping is reserved before entry upload');
select throws_ok($$select public.reserve_device_journal_migration_items(
  '88000000-0000-4000-8000-000000000001',
  jsonb_build_array(jsonb_build_object(
    'source_entry_id','77000000-0000-4000-8000-000000000001',
    'target_entry_id','66000000-0000-4000-8000-000000000002',
    'source_hash',repeat('a',64),
    'source_updated_at','2026-12-10T12:00:00Z',
    'source_pinned_at','2026-12-10T11:00:00Z',
    'pinned',true)))$$,'23505',null,
  'retry cannot replace the account-bound target mapping');
select lives_ok($$insert into public.journal_entries(
  id,title,body,mood,tags,category,entry_date,status)
  values('66000000-0000-4000-8000-000000000001','Private copied title',
    'Synthetic private words','Calm',array['synthetic'],'Personal',
    '2026-12-22','saved')$$,
  'migration target is created only as a private saved journal entry');
select throws_ok($$select public.verify_device_journal_migration_item(
  '88000000-0000-4000-8000-000000000001',
  '77000000-0000-4000-8000-000000000001')$$,'55000',null,
  'pin metadata must match before an item is marked verified');
select lives_ok($$select public.set_journal_pin(
  '66000000-0000-4000-8000-000000000001',true)$$,
  'verified owner can preserve the copied pin');
select lives_ok($$select public.verify_device_journal_migration_item(
  '88000000-0000-4000-8000-000000000001',
  '77000000-0000-4000-8000-000000000001')$$,
  'copied row and pin are verified under Account B');
select is((select count(*)::int from public.public_stories),0,
  'migration never publishes a story snapshot');
select is((public.private_journal_page_after_v2('',null,null,'newest',
  null,null,null,null,null)->0->>'sort_updated_at')::timestamptz,
  '2026-12-10T12:00:00Z'::timestamptz,
  'original local edit timestamp is used for journal ordering');
select is(public.finish_device_journal_migration(
  '88000000-0000-4000-8000-000000000001')->>'copied','1',
  'server finishes only after every item is verified');
select is(public.device_journal_migration_status(
  '88000000-0000-4000-8000-000000000001')->>'state','complete',
  'completed status is durable for the same account');
select is((select mood from public.journal_entries
  where id='66000000-0000-4000-8000-000000000001'),'Calm',
  'existing Calm values are preserved without rewriting older entries');
select lives_ok($$insert into public.journal_entries(
  id,user_id,title,body,tags,category,entry_date,status) values
  ('66000000-0000-4000-8000-000000000002','99000000-0000-4000-8000-000000000102','No mood 2','Synthetic','{}','Personal','2026-12-22','saved'),
  ('66000000-0000-4000-8000-000000000003','99000000-0000-4000-8000-000000000102','No mood 3','Synthetic','{}','Personal','2026-12-22','saved'),
  ('66000000-0000-4000-8000-000000000004','99000000-0000-4000-8000-000000000102','No mood 4','Synthetic','{}','Personal','2026-12-22','saved'),
  ('66000000-0000-4000-8000-000000000005','99000000-0000-4000-8000-000000000102','No mood 5','Synthetic','{}','Personal','2026-12-22','saved'),
  ('66000000-0000-4000-8000-000000000006','99000000-0000-4000-8000-000000000102','No mood 6','Synthetic','{}','Personal','2026-12-22','saved'),
  ('66000000-0000-4000-8000-000000000007','99000000-0000-4000-8000-000000000102','No mood 7','Synthetic','{}','Personal','2026-12-22','saved')$$,
  'new journal rows may omit mood without receiving an automatic Calm value');
select is((select mood from public.journal_entries
  where id='66000000-0000-4000-8000-000000000002'),null,
  'the database preserves an unset mood');
select lives_ok($$select public.set_journal_pin(entry_id,true) from (values
  ('66000000-0000-4000-8000-000000000002'::uuid),
  ('66000000-0000-4000-8000-000000000003'::uuid),
  ('66000000-0000-4000-8000-000000000004'::uuid),
  ('66000000-0000-4000-8000-000000000005'::uuid),
  ('66000000-0000-4000-8000-000000000006'::uuid),
  ('66000000-0000-4000-8000-000000000007'::uuid)
) as pins(entry_id)$$,
  'private pin limit can preserve more than the old six-pin cap');
select is((select count(*)::int from public.private_journal_pins
  where user_id='99000000-0000-4000-8000-000000000102'),7,
  'seven synthetic private pins are retained');
delete from public.journal_entries
where id='66000000-0000-4000-8000-000000000001';
select is((select count(*)::int from deardaily_private.device_journal_migration_items
  where device_journal_id='88000000-0000-4000-8000-000000000001'),1,
  'deleting a cloud copy retains the one-time migration receipt');
select is(public.device_journal_migration_status(
  '88000000-0000-4000-8000-000000000001')->>'state','complete',
  'cloud deletion does not turn a completed migration back into a pending copy');

-- Account C chose keep-local; D did not create a signup intent.
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000103","role":"authenticated"}',true);
select throws_ok($$select public.claim_device_journal_migration(
  '88000000-0000-4000-8000-000000000002',1)$$,'42501',null,
  'a keep-local choice can never start a later copy');
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000104","role":"authenticated"}',true);
select throws_ok($$select public.claim_device_journal_migration(
  '88000000-0000-4000-8000-000000000003',1)$$,'42501',null,
  'an account without a signup-time intent cannot claim a local journal');

reset role;
delete from auth.users where id='99000000-0000-4000-8000-000000000102';
select is((select state from deardaily_private.device_journal_migration_claims
  where device_journal_id='88000000-0000-4000-8000-000000000001'),'retired',
  'one-time reservation remains retired after account deletion');
select ok((select user_id is null and expected_count is null
  from deardaily_private.device_journal_migration_claims
  where device_journal_id='88000000-0000-4000-8000-000000000001'),
  'deletion removes the account identifier and count from the retained receipt');
select is((select count(*)::int from deardaily_private.device_journal_migration_claims
  where device_journal_id='88000000-0000-4000-8000-000000000001'),1,
  'one minimal anti-reassignment tombstone remains');
select is((select count(*)::int from deardaily_private.device_journal_migration_items
  where device_journal_id='88000000-0000-4000-8000-000000000001'),0,
  'account deletion removes entry mappings and integrity fingerprints');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"99000000-0000-4000-8000-000000000101","role":"authenticated"}',true);
select throws_ok($$select public.claim_device_journal_migration(
  '88000000-0000-4000-8000-000000000001',1)$$,'42501',null,
  'deleting Account B does not let Account A import the same local journal');
set local role anon;
select throws_ok($$select public.device_journal_migration_status(
  '88000000-0000-4000-8000-000000000001')$$,'42501',null,
  'anonymous users cannot read migration state');
select ok(not has_function_privilege('anon',
  'public.claim_device_journal_migration(uuid,integer)','execute'),
  'anonymous users cannot reserve a migration');
select * from finish();
rollback;
