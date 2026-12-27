begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id, email_confirmed_at, raw_user_meta_data) values
  ('a5000000-0000-4000-8000-000000000001', now(), jsonb_build_object(
    'deardaily_guest_journal', jsonb_build_object(
      'source_id', 'a6000000-0000-4000-8000-000000000001', 'decision', 'copy'))),
  ('a5000000-0000-4000-8000-000000000002', now(), jsonb_build_object(
    'deardaily_guest_journal', jsonb_build_object(
      'source_id', 'a6000000-0000-4000-8000-000000000001', 'decision', 'copy'))),
  ('a5000000-0000-4000-8000-000000000003', now(), '{}'::jsonb),
  ('a5000000-0000-4000-8000-000000000004', now(), jsonb_build_object(
    'deardaily_guest_journal', jsonb_build_object(
      'source_id', 'a6000000-0000-4000-8000-000000000004', 'decision', 'keep-local'))),
  ('a5000000-0000-4000-8000-000000000005', now(), jsonb_build_object(
    'deardaily_guest_journal', jsonb_build_object(
      'source_id', 'a6000000-0000-4000-8000-000000000004', 'decision', 'copy'))),
  ('a5000000-0000-4000-8000-000000000006', null, jsonb_build_object(
    'deardaily_guest_journal', jsonb_build_object(
      'source_id', 'a6000000-0000-4000-8000-000000000006', 'decision', 'copy'))),
  ('a5000000-0000-4000-8000-000000000007', now(), jsonb_build_object(
    'deardaily_guest_journal', jsonb_build_object(
      'source_id', 'a6000000-0000-4000-8000-000000000006', 'decision', 'copy')));

insert into auth.mfa_factors(id,user_id,factor_type,status,secret,created_at,updated_at) values
  ('a7000000-0000-4000-8000-000000000001','a5000000-0000-4000-8000-000000000001','totp','verified','synthetic-test-only',now(),now()),
  ('a7000000-0000-4000-8000-000000000004','a5000000-0000-4000-8000-000000000004','totp','verified','synthetic-test-only',now(),now());

select is((select count(*)::int from deardaily_private.guest_journal_signup_intents),6,
  'the auth insert trigger captures only supported signup requests');

create temporary table guest_source_payloads(source_entry_id text primary key, payload text not null);
insert into guest_source_payloads
select 'guest-entry-' || n,
  jsonb_build_object(
    'id', 'guest-entry-' || n,
    'created_at', '2026-12-01T08:00:00.000Z',
    'updated_at', format('2026-12-20T10:%s:00.000Z', lpad(n::text, 2, '0')),
    'title', case when n = 1 then '' else 'Synthetic story ' || n end,
    'body', 'Unicode journal text 🌿 — 你好 — ' || n,
    'entry_date', (current_date - (n % 2))::text,
    'mood', case when n % 3 = 0 then null when n = 2 then 'Calm' else 'Reflective' end,
    'category', case when n % 2 = 0 then 'Study' else 'Personal' end,
    'tags', case when n = 1 then to_jsonb(array[
      'one','two','three','four','five','six','seven','eight','nine','ten','eleven'
    ]) else to_jsonb(array['private-' || n]) end,
    'status', 'saved',
    'voice_notes', '[]'::jsonb,
    'music', case when n = 3 then jsonb_build_object(
      'provider','youtube','kind','video','id','dQw4w9WgXcQ','share',false
    ) else null end,
    'writing_document', case when n = 2 then jsonb_build_object(
      'version',1,'icon','🌙','content',jsonb_build_object('type','doc','content',jsonb_build_array(
        jsonb_build_object('type','paragraph','content',jsonb_build_array(
          jsonb_build_object('type','text','text','Bold synthetic text','marks',jsonb_build_array(
            jsonb_build_object('type','bold')))))))) else null end,
    'page_icon', case when n = 2 then '🌙' else null end,
    'cover_preset', case when n = 2 then 'dawn' else null end,
    'pinnedAt', case when n <= 7 then format('2026-12-20T09:%s:00.000Z', lpad(n::text, 2, '0')) else null end
  )::text
from generate_series(1, 37) as n;
grant select on guest_source_payloads to authenticated;

create temporary table guest_copy_map(
  source_entry_id text primary key,
  target_entry_id uuid not null,
  state text not null
);
grant select, insert, update, delete on guest_copy_map to authenticated;

create temporary table guest_manifest as
select jsonb_agg(jsonb_build_object(
  'source_entry_id', source_entry_id,
  'revision', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(payload, 'UTF8')), 'hex')
) order by source_entry_id) as entries
from guest_source_payloads;
grant select on guest_manifest to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.bind_guest_journal_signup(
  'a6000000-0000-4000-8000-000000000001','copy')$$,'42501',null,
  'signup binding RPC requires step-up for a verified MFA account');
select throws_ok($$select * from public.begin_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000001',(select entries from guest_manifest))$$,
  '42501',null,'copy reservation RPC requires step-up for a verified MFA account');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok(public.bind_guest_journal_signup(
  'a6000000-0000-4000-8000-000000000001','copy'),
  'verified account may bind its captured copy intent at AAL2');
insert into guest_copy_map
select * from public.begin_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000001', (select entries from guest_manifest));
select is((select count(*)::int from guest_copy_map),37,'copy reserves all 37 independent cloud IDs');
select is(public.copy_guest_journal_entry(
  'a6000000-0000-4000-8000-000000000001','guest-entry-1',
  (select payload from guest_source_payloads where source_entry_id='guest-entry-1')),
  'written','first private copy write is durable before step-up denial checks');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.copy_guest_journal_entry(
  'a6000000-0000-4000-8000-000000000001','guest-entry-1',
  (select payload from guest_source_payloads where source_entry_id='guest-entry-1'))$$,
  '42501',null,'entry-copy RPC requires step-up for a verified MFA account');
select throws_ok($$select public.confirm_guest_journal_entry_copy(
  'a6000000-0000-4000-8000-000000000001','guest-entry-1')$$,
  '42501',null,'entry-verification RPC requires step-up for a verified MFA account');
select throws_ok($$select public.finish_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000001')$$,
  '42501',null,'copy-completion RPC requires step-up for a verified MFA account');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);

do $$
declare row record; result text;
begin
  for row in
    select p.source_entry_id, p.payload, m.target_entry_id
    from guest_source_payloads p join guest_copy_map m using(source_entry_id)
    order by p.source_entry_id
  loop
    result := public.copy_guest_journal_entry(
      'a6000000-0000-4000-8000-000000000001', row.source_entry_id, row.payload);
    if result <> 'written' then raise exception 'expected first write'; end if;
    -- A lost response followed by a retry must return the same reserved entry.
    if public.copy_guest_journal_entry(
      'a6000000-0000-4000-8000-000000000001', row.source_entry_id, row.payload) <> 'written' then
      raise exception 'retry did not reuse the same target';
    end if;
    if not public.confirm_guest_journal_entry_copy(
      'a6000000-0000-4000-8000-000000000001', row.source_entry_id) then
      raise exception 'entry verification failed';
    end if;
    if public.copy_guest_journal_entry(
      'a6000000-0000-4000-8000-000000000001', row.source_entry_id, row.payload) <> 'verified' then
      raise exception 'verified retry changed state';
    end if;
  end loop;
end;
$$;
select is((select count(*)::int from public.journal_entries),37,'all private entries were copied');
select is((select count(*)::int from public.journal_entries e join guest_copy_map m
  on m.target_entry_id = e.id where e.title = ''),1,'intentionally empty title stays empty');
select is((select count(*)::int from public.journal_entries e where e.mood is null),12,'unset moods survive');
select ok(exists(select 1 from public.journal_entries where mood = 'Calm'),'historical Calm is preserved');
select is((select count(*)::int from public.journal_entries where cardinality(tags) = 11),1,'eleven private tags survive');
select is((select count(*)::int from public.private_journal_pins),7,'seven private pins survive');
select is((select count(*)::int from public.private_journal_pins p
  join guest_copy_map m on m.target_entry_id = p.entry_id
  join guest_source_payloads s using(source_entry_id)
  where p.pinned_at = (s.payload::jsonb ->> 'pinnedAt')::timestamptz),7,
  'private pin timestamps and order match the local source');
select is((select count(*)::int from public.journal_entries e join guest_copy_map m
  on m.target_entry_id=e.id where e.created_at = '2026-12-01T08:00:00.000Z'::timestamptz),37,
  'available local creation timestamps are retained');
select is((select count(*)::int from public.journal_entries where writing_document is not null),1,
  'rich document formatting remains in the private entry');
select is((select count(*)::int from public.public_stories),0,'copy creates no public stories');
select is((select count(*)::int from public.journal_entries e join guest_copy_map m
  on m.target_entry_id=e.id join guest_source_payloads s using(source_entry_id)
  where e.body = (s.payload::jsonb ->> 'body')
    and e.entry_date = (s.payload::jsonb ->> 'entry_date')::date
    and e.updated_at = (s.payload::jsonb ->> 'updated_at')::timestamptz
    and e.category = s.payload::jsonb ->> 'category'
    and e.tags = array(select jsonb_array_elements_text(s.payload::jsonb -> 'tags'))),37,
  'content, date, modification time, category and ordered tags match every source');
select ok(public.finish_guest_journal_copy('a6000000-0000-4000-8000-000000000001'),
  'complete manifest finishes only after every entry is verified');
insert into public.journal_entries(id,title,body,status)
select ('a8000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
  'Account A new ' || n, 'Created after the local copy', 'saved'
from generate_series(1,10) as n;
select is((select count(*)::int from public.journal_entries),47,
  'ten later cloud entries stay independent from the copied manifest');
delete from public.journal_entries where title in ('Account A new 1','Account A new 2');
select is((select count(*)::int from public.journal_entries),45,
  'two cloud deletions do not affect copied local-source records');

-- A later verified account cannot claim this browser source. It cannot inspect
-- private migration tables or cause an extra private copy.
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select * from public.begin_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000001', (select entries from guest_manifest))$$,
  '42501',null,'Account B cannot claim Account A guest source');
select throws_ok($$select * from deardaily_private.guest_journal_copy_items$$,
  '42501',null,'Account B cannot read the private copy manifest');
select is((select count(*)::int from public.journal_entries),0,'Account B receives no entries');

-- A confirmed opt-out consumes the source; an abandoned unverified signup does not.
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.finish_guest_journal_signup_without_copy(
  'a6000000-0000-4000-8000-000000000004')$$,'42501',null,
  'opt-out finalization RPC requires step-up for a verified MFA account');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal2"}', true);
select ok(public.finish_guest_journal_signup_without_copy(
  'a6000000-0000-4000-8000-000000000004'),'confirmed opt-out is recorded at AAL2');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$select * from public.begin_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000004', (select entries from guest_manifest))$$,
  '42501',null,'later account cannot import after opt-out');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select ok(not public.finish_guest_journal_signup_without_copy(
  'a6000000-0000-4000-8000-000000000006'),'unverified signup cannot consume eligibility');
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000007","role":"authenticated"}', true);
select is((select count(*)::int from public.begin_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000006', (select entries from guest_manifest))),37,
  'first verified account can claim after abandoned signup');

-- A deliberately deleted copied entry is never recreated by a stale retry.
select set_config('request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from public.journal_entries),45,
  'returning to Account A sees exactly its 45 independent cloud entries');
delete from public.journal_entries where id = (select target_entry_id from guest_copy_map limit 1);
select is((select count(*)::int from public.journal_entries),44,'deleting a cloud copy leaves the other account entries');
select throws_ok($$select public.copy_guest_journal_entry(
  'a6000000-0000-4000-8000-000000000001',
  (select source_entry_id from guest_copy_map limit 1),
  (select payload from guest_source_payloads limit 1))$$,
  '42501',null,'retry cannot resurrect a deleted cloud copy');
select is((select count(*)::int from public.journal_entries),44,'retry did not recreate deleted content');

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.begin_guest_journal_copy(
  'a6000000-0000-4000-8000-000000000001','[]'::jsonb)$$,
  '42501',null,'anonymous copy is denied');
select ok(not has_function_privilege('anon',
  'public.copy_guest_journal_entry(uuid,text,text)','execute'),
  'anonymous role cannot execute copy entry function');

reset role;
delete from auth.users where id = 'a5000000-0000-4000-8000-000000000001';
select is((select count(*)::int from deardaily_private.guest_journal_copy_items
  where source_id = 'a6000000-0000-4000-8000-000000000001'),0,
  'account deletion removes the private entry ID and revision manifest');
select ok(exists(select 1 from deardaily_private.guest_journal_claims
  where source_id = 'a6000000-0000-4000-8000-000000000001' and user_id is null),
  'account deletion retains only the anonymous source claim to prevent reassignment');
select * from finish();
rollback;
