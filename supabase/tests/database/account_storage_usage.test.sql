begin;
set local search_path = public, extensions;
select plan(8);

insert into auth.users(id)
values ('12000000-0000-0000-0000-000000000001'), ('12000000-0000-0000-0000-000000000002');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into public.journal_entries(id,title,body)
values ('22000000-0000-0000-0000-000000000001', 'Test entry', 'Disposable writing');
select is((public.account_storage_usage()->>'private_audio_bytes')::bigint, 0::bigint, 'empty usage is zero');
select public.reserve_voice_note('22000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 640044, 20);
select is((public.account_storage_usage()->>'private_recordings')::int, 1, 'pending upload still reserves quota');
reset role;
select public.voice_gateway_record('ready','{"id":"32000000-0000-0000-0000-000000000001"}');
set local role authenticated;
update public.journal_entries set voice_notes = '[{"id":"32000000-0000-0000-0000-000000000001","title":"Test","start":0,"end":1,"share":true}]';
select is((public.account_storage_usage('22000000-0000-0000-0000-000000000001')->>'estimated_copy_reservation_bytes')::bigint, 640044::bigint, 'estimate uses original bytes, even for a short clip');
reset role;
select public.voice_gateway_record('stage', jsonb_build_object(
  'id','42000000-0000-0000-0000-000000000001',
  'source_id','32000000-0000-0000-0000-000000000001',
  'user_id','12000000-0000-0000-0000-000000000001',
  'entry_id','22000000-0000-0000-0000-000000000001',
  'version',(select version from public.journal_entries where id='22000000-0000-0000-0000-000000000001')
));
set local role authenticated;
select is((public.account_storage_usage()->>'public_audio_reserved_bytes')::bigint, 640044::bigint, 'staged copy reserves original bytes');
select is((public.account_storage_usage()->>'audio_remaining_bytes')::bigint, (268435456-1280088)::bigint, 'remaining audio reflects both reservations');
select set_config('request.jwt.claims', '{"sub":"12000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((public.account_storage_usage()->>'private_recordings')::int, 0, 'other account recordings never count');
select is((public.account_storage_usage('22000000-0000-0000-0000-000000000001')->>'estimated_copy_reservation_bytes')::bigint, 0::bigint, 'entry argument cannot reveal another account reservation');
set local role anon;
select throws_ok($$select public.account_storage_usage()$$, '42501', null, 'anonymous requests denied');
select * from finish();
rollback;
