begin;
set local search_path = public, extensions;
select plan(10);
insert into auth.users(id) values
('12000000-0000-0000-0000-000000000001'),('12000000-0000-0000-0000-000000000002');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
insert into public.journal_entries(id,title,body) values
('22000000-0000-0000-0000-000000000001','Fixture',E'  one\t two\n üç '),
('22000000-0000-0000-0000-000000000002','Whitespace',E' \n\t ');
select is((public.private_journal_overview(current_date-83,current_date)->>'words')::int,3,'cached count matches whitespace rules');
select is((public.private_journal_overview(current_date-83,current_date)->'activity'->>current_date::text)::int,2,'legacy entries count in private activity');
select is((select status from public.journal_entries where id='22000000-0000-0000-0000-000000000001'),'draft','reading activity preserves legacy status');
select is((select version from public.journal_entries where id='22000000-0000-0000-0000-000000000001'),1,'reading activity preserves the recovery version');
update public.journal_entries set body='Replacement' where id='22000000-0000-0000-0000-000000000001';
select is((public.private_journal_overview(current_date-83,current_date)->>'words')::int,1,'body updates refresh counts');
update public.journal_entries set title='Renamed' where id='22000000-0000-0000-0000-000000000001';
select is((select words from public.journal_word_counts where entry_id='22000000-0000-0000-0000-000000000001'),1,'title changes retain counts');
select throws_ok($$update public.journal_word_counts set words=999$$,'42501',null,'direct count mutation denied');
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*)::int from public.journal_word_counts),0,'another account cannot see cached counts');
select set_config('request.jwt.claims','{"sub":"12000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
delete from public.journal_entries where id='22000000-0000-0000-0000-000000000001';
select is((public.private_journal_overview(current_date-83,current_date)->>'words')::int,0,'deleting entry removes its count');
set local role anon;
select throws_ok($$select * from public.journal_word_counts$$,'42501',null,'anonymous counts denied');
select * from finish();
rollback;
